import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Clock,
  Flame,
  Grid2x2,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  Zap,
} from 'lucide-react';
import type { VocabEntry } from '../../data/types';
import { getDisplayMeaning } from '../../data/vocabLoader';
import {
  generateMatchBoard,
  generateQuizQuestions,
  type MatchTile,
  type QuizKind,
  type QuizQuestion,
} from '../../engine/quizGenerator';
import type { ProgressState } from '../../storage/progressStore';
import { Button25D, type ButtonColor } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface QuizScreenProps {
  entries: VocabEntry[];
  progress: ProgressState;
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onTtsUnavailable?: () => void;
}

type QuizSubTab = 'quick' | 'match';

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 26,
};

const QUICK_QUIZ_COUNT = 10;
const MATCH_PAIR_COUNT = 6;
const FEEDBACK_ADVANCE_MS = 750;
const MISMATCH_FLASH_MS = 450;

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getQuizKindLabelKey(kind: QuizKind): string {
  if (kind === 'hanzi-to-meaning') return 'quiz.hanziToMeaning';
  if (kind === 'meaning-to-hanzi') return 'quiz.meaningToHanzi';
  return 'quiz.pinyinToHanzi';
}

export function QuizScreen({
  entries,
  progress,
  onRecordPractice,
  onTtsUnavailable,
}: QuizScreenProps): React.JSX.Element {
  const { lang, showPinyin, toneColors, autoPlayTts } = progress.preferences;

  const entriesSignature = `${entries.length}:${entries[0]?.id ?? ''}:${entries[entries.length - 1]?.id ?? ''}`;
  const prevSignatureRef = useRef(entriesSignature);
  const prevLangRef = useRef(lang);

  const [subTab, setSubTab] = useState<QuizSubTab>('quick');

  // --- Quick Quiz State ---
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    generateQuizQuestions(entries, progress.cards, QUICK_QUIZ_COUNT, Math.random, lang),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [isQuizComplete, setIsQuizComplete] = useState(false);

  // --- Pop Match State ---
  const [tiles, setTiles] = useState<MatchTile[]>(() =>
    generateMatchBoard(entries, lang, MATCH_PAIR_COUNT),
  );
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [matchedTileIds, setMatchedTileIds] = useState<Set<string>>(() => new Set());
  const [mismatchTileIds, setMismatchTileIds] = useState<Set<string>>(() => new Set());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isMatchComplete, setIsMatchComplete] = useState(false);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mismatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (mismatchTimerRef.current !== null) {
      clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const startNewQuickRound = useCallback(() => {
    clearTimers();
    setQuestions(generateQuizQuestions(entries, progress.cards, QUICK_QUIZ_COUNT, Math.random, lang));
    setCurrentIndex(0);
    setSelectedIndex(null);
    setCombo(0);
    setCorrectCount(0);
    setXpEarned(0);
    setIsQuizComplete(false);
  }, [clearTimers, entries, progress.cards, lang]);

  const startNewMatchRound = useCallback(() => {
    clearTimers();
    setTiles(generateMatchBoard(entries, lang, MATCH_PAIR_COUNT));
    setSelectedTileId(null);
    setMatchedTileIds(new Set());
    setMismatchTileIds(new Set());
    setElapsedSeconds(0);
    setIsMatchComplete(false);
  }, [clearTimers, entries, lang]);

  // Reset both games cleanly when switching HSK level
  useEffect(() => {
    if (prevSignatureRef.current !== entriesSignature) {
      prevSignatureRef.current = entriesSignature;
      startNewQuickRound();
      startNewMatchRound();
    }
  }, [entriesSignature, startNewQuickRound, startNewMatchRound]);

  // Refresh both Quick Quiz and Pop Match when UI language switches
  useEffect(() => {
    if (prevLangRef.current !== lang) {
      prevLangRef.current = lang;
      startNewQuickRound();
      startNewMatchRound();
    }
  }, [lang, startNewQuickRound, startNewMatchRound]);

  // Gentle elapsed timer for Pop Match
  useEffect(() => {
    if (subTab !== 'match' || isMatchComplete || tiles.length === 0) {
      return;
    }
    const intervalId = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(intervalId);
  }, [subTab, isMatchComplete, tiles.length]);

  const speakWord = useCallback(
    (hanzi: string) => {
      const ok = ttsEngine.speakChinese(hanzi, 'normal');
      if (!ok) {
        onTtsUnavailable?.();
      }
    },
    [onTtsUnavailable],
  );

  const handleSwitchTab = useCallback(
    (nextTab: QuizSubTab) => {
      if (nextTab === subTab) return;
      soundEngine.playPop();

      if (advanceTimerRef.current !== null) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
        const isLast = currentIndex + 1 >= questions.length;
        if (isLast) {
          setIsQuizComplete(true);
        } else {
          setCurrentIndex((prev) => prev + 1);
          setSelectedIndex(null);
        }
      }

      if (mismatchTimerRef.current !== null) {
        clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
        setMismatchTileIds(new Set());
      }

      setSubTab(nextTab);
    },
    [subTab, currentIndex, questions.length],
  );

  const currentQuestion = questions[currentIndex] ?? null;

  const handleSelectOption = useCallback(
    (optionIdx: number) => {
      if (!currentQuestion || selectedIndex !== null || isQuizComplete) {
        return;
      }

      const isCorrect = optionIdx === currentQuestion.correctIndex;
      const xpDelta = isCorrect ? 10 : 2;
      setSelectedIndex(optionIdx);

      if (isCorrect) {
        const nextCombo = combo + 1;
        soundEngine.playCorrect(nextCombo - 1);
        setCombo(nextCombo);
        setCorrectCount((prev) => prev + 1);
      } else {
        soundEngine.playWrong();
        setCombo(0);
      }

      setXpEarned((prev) => prev + xpDelta);
      onRecordPractice(currentQuestion.entry.id, isCorrect, xpDelta);

      if (autoPlayTts) {
        speakWord(currentQuestion.entry.hanzi);
      }

      const isLast = currentIndex + 1 >= questions.length;
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        if (isLast) {
          setIsQuizComplete(true);
          soundEngine.playVictory();
        } else {
          setCurrentIndex((prev) => prev + 1);
          setSelectedIndex(null);
        }
      }, FEEDBACK_ADVANCE_MS);
    },
    [
      currentQuestion,
      selectedIndex,
      isQuizComplete,
      combo,
      onRecordPractice,
      autoPlayTts,
      speakWord,
      currentIndex,
      questions.length,
    ],
  );

  const handleTapTile = useCallback(
    (tile: MatchTile) => {
      if (isMatchComplete || matchedTileIds.has(tile.tileId)) {
        return;
      }

      // Clear any active mismatch flash immediately so fast tapping stays responsive
      if (mismatchTimerRef.current !== null) {
        clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
      }
      if (mismatchTileIds.size > 0) {
        setMismatchTileIds(new Set());
      }

      // Tapping the same selected tile deselects it
      if (selectedTileId === tile.tileId) {
        setSelectedTileId(null);
        return;
      }

      // First tile selection
      if (selectedTileId === null) {
        soundEngine.playPop();
        setSelectedTileId(tile.tileId);
        return;
      }

      // Second tile selection
      const firstTile = tiles.find((item) => item.tileId === selectedTileId);
      if (!firstTile) {
        setSelectedTileId(tile.tileId);
        return;
      }

      if (firstTile.vocabId === tile.vocabId && firstTile.side !== tile.side) {
        const nextMatched = new Set(matchedTileIds);
        nextMatched.add(firstTile.tileId);
        nextMatched.add(tile.tileId);

        const nextPairsMatched = nextMatched.size / 2;
        soundEngine.playCorrect(nextPairsMatched - 1);
        onRecordPractice(firstTile.vocabId, true, 8);
        setMatchedTileIds(nextMatched);
        setSelectedTileId(null);

        if (nextMatched.size >= tiles.length) {
          setIsMatchComplete(true);
          soundEngine.playVictory();
        }
      } else {
        soundEngine.playWrong();
        setSelectedTileId(null);
        setMismatchTileIds(new Set([firstTile.tileId, tile.tileId]));
        mismatchTimerRef.current = setTimeout(() => {
          mismatchTimerRef.current = null;
          setMismatchTileIds(new Set());
        }, MISMATCH_FLASH_MS);
      }
    },
    [
      isMatchComplete,
      matchedTileIds,
      mismatchTileIds.size,
      selectedTileId,
      tiles,
      onRecordPractice,
    ],
  );

  const totalPairs = Math.floor(tiles.length / 2);
  const matchedPairs = Math.floor(matchedTileIds.size / 2);
  const accuracyPct =
    questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
  const quizProgressPct =
    questions.length > 0
      ? Math.round(
          ((isQuizComplete ? questions.length : currentIndex) / questions.length) * 100,
        )
      : 0;

  return (
    <section className="w-full max-w-6xl mx-auto flex flex-col gap-5">
      {/* Top 2-Pill Sub-Tab Switcher (full-width on mobile, centered on desktop) */}
      <div className="flex items-center justify-center">
        <div
          role="group"
          aria-label="Quiz modes"
          className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-2 p-1.5 rounded-2xl bg-white/85 backdrop-blur-md border-2 border-slate-200/90 shadow-sm"
        >
          <button
            type="button"
            aria-pressed={subTab === 'quick'}
            onClick={() => handleSwitchTab('quick')}
            className={[
              'inline-flex items-center justify-center gap-2 px-3 sm:px-5 py-2.5 sm:py-2 rounded-xl border-2 border-b-[4px] font-display font-bold text-sm transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
              subTab === 'quick'
                ? 'bg-[#FF7A59] border-[#EA580C] text-white bevel-25d'
                : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'quiz.quickQuiz')}</span>
          </button>

          <button
            type="button"
            aria-pressed={subTab === 'match'}
            onClick={() => handleSwitchTab('match')}
            className={[
              'inline-flex items-center justify-center gap-2 px-3 sm:px-5 py-2.5 sm:py-2 rounded-xl border-2 border-b-[4px] font-display font-bold text-sm transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
              subTab === 'match'
                ? 'bg-[#8B5CF6] border-[#6D28D9] text-white bevel-25d'
                : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            <Grid2x2 className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'quiz.popMatch')}</span>
          </button>
        </div>
      </div>

      {/* MODE A: QUICK QUIZ */}
      {subTab === 'quick' && (
        <>
          {!isQuizComplete && currentQuestion ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px] gap-6 items-start">
              <div className="flex flex-col gap-4">
              {/* Progress Bar & Combo Pill */}
              <div className="flex items-center gap-3 px-1">
                <div className="flex-1 h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF7A59] to-[#FBBF24] transition-all duration-300"
                    style={{ width: `${Math.max(6, quizProgressPct)}%` }}
                  />
                </div>

                <span className="text-xs font-extrabold text-slate-500 tabular-nums shrink-0">
                  {t(lang, 'quiz.questionProgress', {
                    current: currentIndex + 1,
                    total: questions.length,
                  })}
                </span>

                {combo > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-xs font-extrabold shrink-0">
                    <Flame className="w-3.5 h-3.5 text-[#EA580C]" />
                    <span>{t(lang, 'quiz.combo', { count: combo })}</span>
                  </span>
                )}
              </div>

              {/* Prompt Card */}
              <motion.div
                key={`${currentQuestion.entry.id}-${currentIndex}`}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={SPRING_TRANSITION}
              >
                <Card25D className="p-6 sm:p-8 flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200/80 text-sky-700 text-xs font-extrabold">
                      {t(lang, getQuizKindLabelKey(currentQuestion.kind))}
                    </span>

                    <button
                      type="button"
                      aria-label={t(lang, 'study.listenNormal')}
                      onClick={() => speakWord(currentQuestion.entry.hanzi)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-slate-200 border-b-[3px] bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-700 text-xs font-bold transition-all cursor-pointer active:translate-y-[1px]"
                    >
                      <Volume2 className="w-4 h-4 text-[#0284C7]" />
                      <span className="hidden sm:inline">{t(lang, 'study.listenNormal')}</span>
                    </button>
                  </div>

                  <div
                    data-testid="quiz-prompt"
                    className="flex flex-col items-center justify-center text-center py-4 sm:py-6 gap-3"
                  >
                    {currentQuestion.kind === 'hanzi-to-meaning' && (
                      <>
                        <div className="font-hanzi font-bold text-5xl sm:text-7xl text-slate-900 leading-tight">
                          {currentQuestion.entry.hanzi}
                        </div>
                        {showPinyin && (
                          <TonePinyin
                            pinyin={currentQuestion.entry.pinyin}
                            tones={currentQuestion.entry.tones}
                            colored={toneColors}
                            className="text-xl sm:text-2xl justify-center"
                          />
                        )}
                      </>
                    )}

                    {currentQuestion.kind === 'meaning-to-hanzi' && (
                      <p className="text-2xl sm:text-4xl font-display font-extrabold text-slate-800 leading-snug max-w-xl">
                        {getDisplayMeaning(currentQuestion.entry, lang)}
                      </p>
                    )}

                    {currentQuestion.kind === 'pinyin-to-hanzi' && (
                      <TonePinyin
                        pinyin={currentQuestion.entry.pinyin}
                        tones={currentQuestion.entry.tones}
                        colored={toneColors}
                        className="text-3xl sm:text-5xl justify-center"
                      />
                    )}
                  </div>
                </Card25D>
              </motion.div>

              {/* Tactile 2.5D Option Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {currentQuestion.options.map((option, idx) => {
                  const isAnswered = selectedIndex !== null;
                  const isCorrectOption = idx === currentQuestion.correctIndex;
                  const isWrongSelected = idx === selectedIndex && !isCorrectOption;

                  let buttonColor: ButtonColor = 'white';
                  if (isAnswered) {
                    if (isCorrectOption) {
                      buttonColor = 'mint';
                    } else if (isWrongSelected) {
                      buttonColor = 'coral';
                    }
                  }

                  const isHanziChoice = currentQuestion.kind !== 'hanzi-to-meaning';

                  return (
                    <Button25D
                      key={option.id}
                      data-testid="quiz-option"
                      color={buttonColor}
                      size="lg"
                      fullWidth
                      disabled={isAnswered && !isCorrectOption && !isWrongSelected}
                      onClick={() => handleSelectOption(idx)}
                      className={[
                        'min-h-[68px] px-5 py-3.5 text-center justify-center',
                        isHanziChoice ? 'font-hanzi text-2xl sm:text-3xl' : 'text-base sm:text-lg',
                      ].join(' ')}
                    >
                      {isHanziChoice
                        ? option.hanzi
                        : getDisplayMeaning(option, lang)}
                    </Button25D>
                  );
                })}
              </div>
              </div>

              {/* Right Widescreen Live Quiz Stats Panel */}
              <aside className="hidden lg:flex flex-col gap-4">
                <Card25D className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-extrabold text-[#1E293B]">
                      {t(lang, 'quiz.quickQuiz')}
                    </span>
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-700">
                      +{xpEarned} XP
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3 text-center">
                      <div className="font-display text-2xl font-extrabold text-[#059669] tabular-nums">
                        {currentIndex > 0
                          ? Math.round((correctCount / Math.max(1, currentIndex + (selectedIndex !== null ? 1 : 0))) * 100)
                          : 100}%
                      </div>
                      <div className="text-[11px] font-bold text-slate-500">
                        {t(lang, 'quiz.accuracy')}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-orange-50 border border-orange-200/80 p-3 text-center">
                      <div className="font-display text-2xl font-extrabold text-[#EA580C] tabular-nums">
                        x{combo}
                      </div>
                      <div className="text-[11px] font-bold text-slate-500">Combo</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
                      <span>Progress</span>
                      <span className="tabular-nums">
                        {currentIndex + 1}/{questions.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {questions.map((q, idx) => (
                        <div
                          key={`${q.entry.id}-${idx}`}
                          className={[
                            'h-2.5 rounded-full transition-colors',
                            idx < currentIndex
                              ? 'bg-[#10B981]'
                              : idx === currentIndex
                                ? 'bg-[#FF7A59]'
                                : 'bg-slate-200',
                          ].join(' ')}
                        />
                      ))}
                    </div>
                  </div>
                </Card25D>
              </aside>
            </div>
          ) : (
            /* Quick Quiz Round Complete Card */
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={SPRING_TRANSITION}
            >
              <Card25D className="p-8 sm:p-10 text-center flex flex-col items-center gap-5">
                <div className="w-16 h-16 rounded-3xl bg-amber-100 border-2 border-amber-200 flex items-center justify-center text-amber-600">
                  <Trophy className="w-9 h-9" />
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-800">
                  {t(lang, 'quiz.roundComplete')}
                </h2>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 w-full max-w-sm">
                  <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-200/80 p-4 flex flex-col items-center gap-1">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                      {t(lang, 'quiz.accuracy')}
                    </span>
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-600 tabular-nums">
                      {accuracyPct}%
                    </span>
                  </div>

                  <div className="rounded-2xl bg-amber-50 border-2 border-amber-200/80 p-4 flex flex-col items-center gap-1">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-amber-700">
                      {t(lang, 'quiz.xpEarned')}
                    </span>
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-amber-600 tabular-nums">
                      +{xpEarned} XP
                    </span>
                  </div>
                </div>

                <Button25D
                  color="coral"
                  size="lg"
                  onClick={() => {
                    soundEngine.playPop();
                    startNewQuickRound();
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t(lang, 'quiz.playAgain')}</span>
                </Button25D>
              </Card25D>
            </motion.div>
          )}
        </>
      )}

      {/* MODE B: POP MATCH */}
      {subTab === 'match' && (
        <>
          {!isMatchComplete ? (
            <div className="flex flex-col gap-4">
              {/* Pop Match HUD: Pairs Counter + Gentle Elapsed Timer */}
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-white/90 border-2 border-slate-200 text-slate-700 text-sm font-extrabold">
                  <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
                  <span>
                    {t(lang, 'quiz.pairsMatched', {
                      matched: matchedPairs,
                      total: totalPairs,
                    })}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-white/90 border-2 border-slate-200 text-slate-600 text-sm font-extrabold tabular-nums">
                  <Clock className="w-4 h-4 text-[#0284C7]" />
                  <span>{formatElapsed(elapsedSeconds)}</span>
                </span>
              </div>

              {/* Tactile 2.5D Tile Grid (3x4 on mobile, 4x3 on desktop) */}
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {tiles.map((tile) => {
                  const isMatched = matchedTileIds.has(tile.tileId);
                  const isSelected = selectedTileId === tile.tileId;
                  const isMismatch = mismatchTileIds.has(tile.tileId);

                  return (
                    <button
                      key={tile.tileId}
                      type="button"
                      data-testid="match-tile"
                      aria-pressed={isSelected}
                      disabled={isMatched}
                      onClick={() => handleTapTile(tile)}
                      className={[
                        'relative min-h-[88px] sm:min-h-[104px] p-2.5 sm:p-3 rounded-2xl border-2 border-b-[5px] flex flex-col items-center justify-center text-center gap-1 transition-all duration-150 select-none',
                        isMatched
                          ? 'bg-emerald-50/70 border-emerald-200 border-b-emerald-200 text-emerald-600 opacity-40 scale-95 cursor-default'
                          : isMismatch
                            ? 'bg-[#FF7A59]/15 border-[#EA580C] border-b-[#EA580C] text-[#EA580C] cursor-pointer'
                            : isSelected
                              ? 'bg-sky-50 border-[#0284C7] border-b-[#0369A1] text-slate-900 -translate-y-0.5 cursor-pointer bevel-25d'
                              : 'bg-white/95 border-slate-200 border-b-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer active:translate-y-[2px] active:border-b-2',
                      ].join(' ')}
                    >
                      {isMatched && (
                        <Check
                          className="w-4 h-4 text-emerald-500 absolute top-2 right-2"
                          aria-hidden="true"
                        />
                      )}

                      {tile.side === 'hanzi' ? (
                        <>
                          <span className="font-hanzi font-bold text-xl sm:text-2xl leading-tight">
                            {tile.label}
                          </span>
                          {showPinyin && tile.sublabel && (
                            <span className="text-[11px] sm:text-xs font-bold text-slate-500">
                              {tile.sublabel}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs sm:text-sm font-bold leading-snug line-clamp-3">
                          {tile.label}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Pop Match Celebratory Completion Card */
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={SPRING_TRANSITION}
            >
              <Card25D className="p-8 sm:p-10 text-center flex flex-col items-center gap-5">
                <div className="w-16 h-16 rounded-3xl bg-violet-100 border-2 border-violet-200 flex items-center justify-center text-violet-600">
                  <Sparkles className="w-9 h-9" />
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-800">
                  {t(lang, 'quiz.matchComplete')}
                </h2>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 w-full max-w-sm">
                  <div className="rounded-2xl bg-sky-50 border-2 border-sky-200/80 p-4 flex flex-col items-center gap-1">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-sky-700">
                      {t(lang, 'quiz.pairsMatched', {
                        matched: totalPairs,
                        total: totalPairs,
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-display text-2xl sm:text-3xl font-extrabold text-sky-600 tabular-nums">
                      <Clock className="w-5 h-5" />
                      <span>{formatElapsed(elapsedSeconds)}</span>
                    </span>
                  </div>

                  <div className="rounded-2xl bg-amber-50 border-2 border-amber-200/80 p-4 flex flex-col items-center gap-1">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-amber-700">
                      {t(lang, 'quiz.xpEarned')}
                    </span>
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-amber-600 tabular-nums">
                      +{totalPairs * 8} XP
                    </span>
                  </div>
                </div>

                <Button25D
                  color="lavender"
                  size="lg"
                  onClick={() => {
                    soundEngine.playPop();
                    startNewMatchRound();
                  }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t(lang, 'quiz.playAgain')}</span>
                </Button25D>
              </Card25D>
            </motion.div>
          )}
        </>
      )}
    </section>
  );
}
