import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Folder,
  Grid2x2,
  ListChecks,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  Zap,
} from 'lucide-react';
import type { VocabEntry } from '../../data/types';
import { getDisplayMeaning } from '../../data/vocabLoader';
import { splitIntoDecks } from '../../engine/srs';
import {
  generateMatchBoard,
  generateQuizQuestions,
  type MatchTile,
  type QuizKind,
  type QuizQuestion,
} from '../../engine/quizGenerator';
import type { ProgressState } from '../../storage/progressStore';
import { deckToVocabEntries, type TeacherDeck } from '../../storage/teacherStore';
import { Button25D, type ButtonColor } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { LessonBrowser } from '../../components/LessonBrowser';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface QuizScreenProps {
  entries: VocabEntry[];
  hskEntries?: VocabEntry[];
  progress: ProgressState;
  activeUnitNumber?: number;
  onSelectUnitNumber?: (unit: number) => void;
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onOpenCustomDecks?: () => void;
  personalDecks?: TeacherDeck[];
  personalFolders?: string[];
  activeCustomDeckId?: string | null;
  onStudyPersonalDeck?: (deck: TeacherDeck) => void;
  onTtsUnavailable?: () => void;
}

type QuizSubTab = 'quick' | 'match' | 'mixed';
type MixedCountOption = 10 | 20 | 30 | 'all';

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 26,
};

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
  hskEntries,
  progress,
  activeUnitNumber,
  onSelectUnitNumber,
  onRecordPractice,
  onOpenCustomDecks,
  personalDecks = [],
  personalFolders = [],
  activeCustomDeckId = null,
  onStudyPersonalDeck,
  onTtsUnavailable,
}: QuizScreenProps): React.JSX.Element {
  const { lang, showPinyin, toneColors, autoPlayTts } = progress.preferences;

  const decks = useMemo(() => splitIntoDecks(entries, 20), [entries]);
  const [localUnitNumber, setLocalUnitNumber] = useState<number>(activeUnitNumber ?? 1);
  const [showWordListMeanings, setShowWordListMeanings] = useState<boolean>(false);

  const currentUnitNumber = activeUnitNumber ?? localUnitNumber;
  const activeUnit = useMemo(
    () => decks.find((d) => d.index === currentUnitNumber) ?? decks[0] ?? null,
    [decks, currentUnitNumber],
  );
  const unitEntries = useMemo(
    () => (activeUnit && activeUnit.entries.length > 0 ? activeUnit.entries : entries),
    [activeUnit, entries],
  );
  // Ensure at least 4 entries for 4-choice options if a tiny last unit has <4 words
  const quizPool = useMemo(
    () => (unitEntries.length >= 4 ? unitEntries : entries),
    [unitEntries, entries],
  );
  const roundQuestionCount = Math.max(1, unitEntries.length);

  const unitMasteryStats = useMemo(() => {
    let mastered = 0;
    let notMastered = 0;
    let unseen = 0;
    for (const entry of unitEntries) {
      const st = progress.cards[entry.id]?.status;
      if (st === 'mastered') mastered += 1;
      else if (st === 'learning') notMastered += 1;
      else unseen += 1;
    }
    return { mastered, notMastered, unseen };
  }, [unitEntries, progress.cards]);

  const unmasteredUnitEntries = useMemo(
    () => unitEntries.filter((e) => progress.cards[e.id]?.status !== 'mastered'),
    [unitEntries, progress.cards],
  );

  const entriesSignature = `${entries.length}:${entries[0]?.id ?? ''}:${entries[entries.length - 1]?.id ?? ''}:u${activeUnit?.index ?? 1}`;
  const prevSignatureRef = useRef(entriesSignature);
  const prevLangRef = useRef(lang);

  const [subTab, setSubTab] = useState<QuizSubTab>('quick');

  // --- Mixed Test (Ôn tổng hợp) Builder State ---
  const hskDecks = useMemo(() => splitIntoDecks(hskEntries ?? entries, 20), [hskEntries, entries]);
  const [selectedMixUnits, setSelectedMixUnits] = useState<Set<number>>(() => new Set([1]));
  const [selectedMixDeckIds, setSelectedMixDeckIds] = useState<Set<string>>(() => new Set());
  const [mixedCountOption, setMixedCountOption] = useState<MixedCountOption>(20);
  const [mixedActive, setMixedActive] = useState<boolean>(false);

  const mixedPool = useMemo(() => {
    const collected: VocabEntry[] = [];
    const seenIds = new Set<string>();
    for (const d of hskDecks) {
      if (!selectedMixUnits.has(d.index)) continue;
      for (const e of d.entries) {
        if (!seenIds.has(e.id)) {
          seenIds.add(e.id);
          collected.push(e);
        }
      }
    }
    for (const deck of personalDecks) {
      if (!selectedMixDeckIds.has(deck.id)) continue;
      for (const e of deckToVocabEntries(deck)) {
        if (!seenIds.has(e.id)) {
          seenIds.add(e.id);
          collected.push(e);
        }
      }
    }
    return collected;
  }, [hskDecks, selectedMixUnits, personalDecks, selectedMixDeckIds]);

  const mixedTargetCount =
    mixedCountOption === 'all'
      ? mixedPool.length
      : Math.min(mixedCountOption, mixedPool.length);

  // --- Quick Quiz State (always linear 1 -> N by default!) ---
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    generateQuizQuestions(quizPool, progress.cards, roundQuestionCount, Math.random, lang, 'linear'),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [isQuizComplete, setIsQuizComplete] = useState(false);
  const [mobileWordListOpen, setMobileWordListOpen] = useState(false);

  // --- Pop Match State ---
  const [tiles, setTiles] = useState<MatchTile[]>(() =>
    generateMatchBoard(quizPool, lang, MATCH_PAIR_COUNT),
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

  const startNewQuickRound = useCallback(
    (onlyWeak = false) => {
      clearTimers();
      const targetPool =
        onlyWeak && unmasteredUnitEntries.length >= 4
          ? unmasteredUnitEntries
          : quizPool;
      const targetCount = onlyWeak
        ? Math.max(1, unmasteredUnitEntries.length)
        : roundQuestionCount;
      setQuestions(
        generateQuizQuestions(
          targetPool,
          progress.cards,
          targetCount,
          Math.random,
          lang,
          onlyWeak ? 'random' : 'linear',
        ),
      );
      setCurrentIndex(0);
      setSelectedIndex(null);
      setCombo(0);
      setCorrectCount(0);
      setXpEarned(0);
      setIsQuizComplete(false);
    },
    [
      clearTimers,
      quizPool,
      unmasteredUnitEntries,
      roundQuestionCount,
      progress.cards,
      lang,
    ],
  );

  const startMixedRound = useCallback(() => {
    if (mixedPool.length < 2) return;
    clearTimers();
    const targetCount =
      mixedCountOption === 'all'
        ? mixedPool.length
        : Math.min(mixedCountOption, mixedPool.length);
    setQuestions(
      generateQuizQuestions(
        mixedPool,
        progress.cards,
        targetCount,
        Math.random,
        lang,
        'random',
      ),
    );
    setCurrentIndex(0);
    setSelectedIndex(null);
    setCombo(0);
    setCorrectCount(0);
    setXpEarned(0);
    setIsQuizComplete(false);
    setMixedActive(true);
  }, [clearTimers, mixedPool, mixedCountOption, progress.cards, lang]);

  const startNewMatchRound = useCallback(() => {
    clearTimers();
    setTiles(generateMatchBoard(quizPool, lang, MATCH_PAIR_COUNT));
    setSelectedTileId(null);
    setMatchedTileIds(new Set());
    setMismatchTileIds(new Set());
    setElapsedSeconds(0);
    setIsMatchComplete(false);
  }, [clearTimers, quizPool, lang]);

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
      if (nextTab === 'quick') {
        setMixedActive(false);
        startNewQuickRound(false);
      } else if (nextTab === 'mixed') {
        setMixedActive(false);
      }
    },
    [subTab, currentIndex, questions.length, startNewQuickRound],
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
    <section className="w-full max-w-6xl mx-auto flex flex-col gap-3.5 sm:gap-5">
      {/* Top 3-Tab Sub-Mode Switcher: Quick Quiz | Pop Match | Mixed Test */}
      <div className="flex items-center justify-center">
        <div
          role="group"
          aria-label="Quiz modes"
          className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 sm:gap-2 p-1 sm:p-1.5 rounded-2xl bg-white/85 backdrop-blur-md border-2 border-slate-200/90 shadow-sm"
        >
          <button
            type="button"
            aria-pressed={subTab === 'quick'}
            onClick={() => handleSwitchTab('quick')}
            className={[
              'inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-1.5 sm:px-5 py-1.5 sm:py-2 rounded-xl border-2 border-b-[4px] font-display font-bold text-[11px] sm:text-sm leading-tight text-center transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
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
              'inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-1.5 sm:px-5 py-1.5 sm:py-2 rounded-xl border-2 border-b-[4px] font-display font-bold text-[11px] sm:text-sm leading-tight text-center transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
              subTab === 'match'
                ? 'bg-[#8B5CF6] border-[#6D28D9] text-white bevel-25d'
                : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            <Grid2x2 className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'quiz.popMatch')}</span>
          </button>

          <button
            type="button"
            aria-pressed={subTab === 'mixed'}
            onClick={() => handleSwitchTab('mixed')}
            className={[
              'inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-1.5 sm:px-5 py-1.5 sm:py-2 rounded-xl border-2 border-b-[4px] font-display font-bold text-[11px] sm:text-sm leading-tight text-center transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
              subTab === 'mixed'
                ? 'bg-[#10B981] border-[#059669] text-white bevel-25d'
                : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100',
            ].join(' ')}
          >
            <Shuffle className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'quiz.mixedTest')}</span>
          </button>
        </div>
      </div>

      {/* MODE C: MIXED TEST BUILDER (simple 2-step picker) */}
      {subTab === 'mixed' && !mixedActive && (
        <Card25D className="p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#1E293B] flex items-center gap-2">
              <Shuffle className="w-6 h-6 text-[#10B981]" />
              <span>{t(lang, 'quiz.mixedTest')}</span>
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-slate-500">
              {t(lang, 'quiz.mixedSubtitle')}
            </p>
          </div>

          {/* Step 1: Select HSK Lessons & Personal Decks */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-[#1E293B]">
                {t(lang, 'quiz.mixedPickLessons')}
              </span>
              {hskDecks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    if (selectedMixUnits.size === hskDecks.length) {
                      setSelectedMixUnits(new Set());
                    } else {
                      setSelectedMixUnits(new Set(hskDecks.map((d) => d.index)));
                    }
                  }}
                  className="text-xs font-extrabold text-[#0284C7] hover:underline cursor-pointer"
                >
                  {selectedMixUnits.size === hskDecks.length
                    ? t(lang, 'teacher.deselectAll')
                    : t(lang, 'teacher.selectAll')}
                </button>
              )}
            </div>

            {hskDecks.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
                {hskDecks.map((deck) => {
                  const picked = selectedMixUnits.has(deck.index);
                  return (
                    <button
                      key={deck.index}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setSelectedMixUnits((prev) => {
                          const next = new Set(prev);
                          if (next.has(deck.index)) next.delete(deck.index);
                          else next.add(deck.index);
                          return next;
                        });
                      }}
                      className={[
                        'w-full flex items-center justify-between gap-1 rounded-xl border-2 px-2.5 py-2 text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer',
                        picked
                          ? 'bg-[#0284C7] border-[#0369A1] text-white shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-sky-300',
                      ].join(' ')}
                    >
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span
                          aria-hidden="true"
                          className={[
                            'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                            picked
                              ? 'bg-white/20 border-white/40 text-white'
                              : 'bg-white border-slate-300 text-transparent',
                          ].join(' ')}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                        <span className="truncate">{t(lang, 'study.lessonLabel', { index: deck.index })}</span>
                      </span>
                      <span
                        className={[
                          'shrink-0 text-[11px] tabular-nums',
                          picked ? 'opacity-85' : 'text-slate-400',
                        ].join(' ')}
                      >
                        {deck.entries.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {personalDecks.filter((d) => d.items.length > 0).length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="text-xs font-extrabold text-violet-700 flex items-center gap-1.5">
                  <Folder className="w-3.5 h-3.5" />
                  <span>{t(lang, 'teacher.personalDecks')}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {personalDecks
                    .filter((d) => d.items.length > 0)
                    .map((deck) => {
                      const picked = selectedMixDeckIds.has(deck.id);
                      return (
                        <button
                          key={deck.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setSelectedMixDeckIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(deck.id)) next.delete(deck.id);
                              else next.add(deck.id);
                              return next;
                            });
                          }}
                          className={[
                            'w-full flex items-center justify-between gap-1.5 rounded-xl border-2 px-2.5 py-2 text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer',
                            picked
                              ? 'bg-[#8B5CF6] border-[#6D28D9] text-white shadow-xs'
                              : 'bg-violet-50/60 border-violet-200 text-violet-800 hover:bg-violet-100',
                          ].join(' ')}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className={[
                                'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                                picked
                                  ? 'bg-white/20 border-white/40 text-white'
                                  : 'bg-white border-violet-300 text-transparent',
                              ].join(' ')}
                            >
                              <Check className="w-2.5 h-2.5" />
                            </span>
                            <span className="truncate">
                              {deck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck')}
                            </span>
                          </span>
                          <span
                            className={[
                              'shrink-0 text-[11px] tabular-nums',
                              picked ? 'opacity-85' : 'text-violet-500',
                            ].join(' ')}
                          >
                            {deck.items.length}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Question Count + 1-Click Start */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="block text-xs sm:text-sm font-extrabold text-[#1E293B]">
                {t(lang, 'quiz.mixedPickCount')}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {([10, 20, 30, 'all'] as const).map((opt) => {
                  const active = mixedCountOption === opt;
                  return (
                    <button
                      key={String(opt)}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setMixedCountOption(opt);
                      }}
                      className={[
                        'rounded-xl border-2 px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer',
                        active
                          ? 'bg-[#1E293B] border-[#0F172A] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                      ].join(' ')}
                    >
                      {opt === 'all' ? t(lang, 'quiz.mixedCountAll') : `${opt}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2">
              <span className="text-xs font-extrabold text-slate-500">
                {mixedPool.length >= 2
                  ? t(lang, 'quiz.mixedSelectedSummary', {
                      sources: selectedMixUnits.size + selectedMixDeckIds.size,
                      words: mixedPool.length,
                    })
                  : t(lang, 'quiz.mixedNeedSource')}
              </span>
              <Button25D
                color="mint"
                size="md"
                fullWidth
                className="sm:w-auto whitespace-nowrap"
                disabled={mixedPool.length < 2}
                onClick={startMixedRound}
              >
                <Shuffle className="w-4 h-4 shrink-0" />
                <span>
                  {t(lang, 'quiz.mixedStartBtn', { count: Math.max(0, mixedTargetCount) })}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Button25D>
            </div>
          </div>
        </Card25D>
      )}

      {/* MODE A: QUICK QUIZ (linear 1->N) OR ACTIVE MIXED TEST (random priority) */}
      {(subTab === 'quick' || (subTab === 'mixed' && mixedActive)) && (
        <>
          {subTab === 'mixed' && mixedActive && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  clearTimers();
                  setMixedActive(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-600 hover:border-slate-300 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t(lang, 'quiz.mixedChangeSelection')}</span>
              </button>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-extrabold text-emerald-700">
                {t(lang, 'quiz.mixedSelectedSummary', {
                  sources: selectedMixUnits.size + selectedMixDeckIds.size,
                  words: mixedPool.length,
                })}
              </span>
            </div>
          )}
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
                <Card25D className="p-4 sm:p-7 flex flex-col gap-3 sm:gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-sky-50 border border-sky-200/80 text-sky-700 text-[11px] sm:text-xs font-extrabold">
                      {t(lang, getQuizKindLabelKey(currentQuestion.kind))}
                    </span>

                    <button
                      type="button"
                      aria-label={t(lang, 'study.listenNormal')}
                      onClick={() => speakWord(currentQuestion.entry.hanzi)}
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border-2 border-slate-200 border-b-[3px] bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-700 text-xs font-bold transition-all cursor-pointer active:translate-y-[1px]"
                    >
                      <Volume2 className="w-4 h-4 text-[#0284C7]" />
                      <span className="hidden sm:inline">{t(lang, 'study.listenNormal')}</span>
                    </button>
                  </div>

                  <div
                    data-testid="quiz-prompt"
                    className="flex flex-col items-center justify-center text-center py-2 sm:py-5 gap-2 sm:gap-3"
                  >
                    {currentQuestion.kind === 'hanzi-to-meaning' && (
                      <>
                        <div className="font-hanzi font-bold text-4xl sm:text-6xl text-slate-900 leading-tight">
                          {currentQuestion.entry.hanzi}
                        </div>
                        {showPinyin && (
                          <TonePinyin
                            pinyin={currentQuestion.entry.pinyin}
                            tones={currentQuestion.entry.tones}
                            colored={toneColors}
                            className="text-lg sm:text-2xl justify-center"
                          />
                        )}
                      </>
                    )}

                    {currentQuestion.kind === 'meaning-to-hanzi' && (
                      <p className="text-xl sm:text-3xl font-display font-extrabold text-slate-800 leading-snug max-w-xl">
                        {getDisplayMeaning(currentQuestion.entry, lang)}
                      </p>
                    )}

                    {currentQuestion.kind === 'pinyin-to-hanzi' && (
                      <TonePinyin
                        pinyin={currentQuestion.entry.pinyin}
                        tones={currentQuestion.entry.tones}
                        colored={toneColors}
                        className="text-2xl sm:text-5xl justify-center"
                      />
                    )}
                  </div>
                </Card25D>
              </motion.div>

              {/* Tactile 2.5D Option Grid (2x2 on both mobile & desktop!) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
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
                      size="md"
                      fullWidth
                      disabled={isAnswered && !isCorrectOption && !isWrongSelected}
                      onClick={() => handleSelectOption(idx)}
                      className={[
                        'min-h-[56px] sm:min-h-[68px] !px-2.5 sm:!px-5 !py-2.5 sm:!py-3.5 text-center justify-center leading-snug',
                        isHanziChoice
                          ? 'font-hanzi !text-xl sm:!text-3xl'
                          : '!text-xs sm:!text-base',
                      ].join(' ')}
                    >
                      <span className="line-clamp-3">
                        {isHanziChoice
                          ? option.hanzi
                          : getDisplayMeaning(option, lang)}
                      </span>
                    </Button25D>
                  );
                })}
              </div>
              </div>

              {/* Right Sidebar: Live Score/Accuracy Card for Mixed Test, or Lesson Word List for Quick Quiz */}
              {subTab === 'mixed' ? (
                <aside className="flex flex-col gap-4">
                  <Card25D className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-base font-extrabold text-[#1E293B]">
                        {t(lang, 'quiz.mixedTest')}
                      </span>
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-700">
                        +{xpEarned} XP
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3 text-center">
                        <div className="font-display text-2xl font-extrabold text-[#059669] tabular-nums">
                          {currentIndex > 0 || selectedIndex !== null
                            ? Math.round(
                                (correctCount /
                                  Math.max(1, currentIndex + (selectedIndex !== null ? 1 : 0))) *
                                  100,
                              )
                            : 100}
                          %
                        </div>
                        <div className="text-[11px] font-bold text-slate-500">
                          {t(lang, 'quiz.accuracy')}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-sky-50 border border-sky-200/80 p-3 text-center">
                        <div className="font-display text-2xl font-extrabold text-[#0284C7] tabular-nums">
                          {correctCount}/{currentIndex + (selectedIndex !== null ? 1 : 0)}
                        </div>
                        <div className="text-[11px] font-bold text-slate-500">
                          {lang === 'vi' ? 'Câu đúng' : 'Correct'}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-orange-50/80 border border-orange-200/80 px-3.5 py-2.5 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-600">
                        {lang === 'vi' ? 'Chuỗi đúng' : 'Combo'}
                      </span>
                      <span className="font-display text-lg font-extrabold text-[#EA580C]">
                        x{combo}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
                        <span>{lang === 'vi' ? 'Tiến độ' : 'Progress'}</span>
                        <span className="tabular-nums">
                          {currentIndex + 1}/{questions.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {questions.map((q, idx) => (
                          <div
                            key={`${q.entry.id}-${idx}`}
                            className={[
                              'h-2 rounded-full transition-colors',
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
              ) : (
                <aside className="flex flex-col gap-4">
                  <Card25D className="p-3.5 sm:p-5">
                    {/* Mobile Compact Accordion Toggle Header (always open on desktop lg+) */}
                    <button
                      type="button"
                      aria-expanded={mobileWordListOpen}
                      onClick={() => {
                        soundEngine.playPop();
                        setMobileWordListOpen((prev) => !prev);
                      }}
                      className="lg:hidden w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 border border-orange-200 text-[#EA580C]">
                          <ListChecks className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-extrabold text-[#1E293B] truncate">
                            {t(lang, 'quiz.unitWordsTitle', { unit: activeUnit?.index ?? 1 })}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-extrabold tabular-nums">
                            <span className="text-emerald-600">{unitMasteryStats.mastered} {t(lang, 'quiz.statusMastered').toLowerCase()}</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-amber-600">{unitMasteryStats.notMastered} {t(lang, 'quiz.statusNotMastered').toLowerCase()}</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-slate-500">{unitMasteryStats.unseen} {t(lang, 'quiz.statusUnseen').toLowerCase()}</span>
                          </div>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-slate-500 transition-transform duration-200 ${mobileWordListOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>

                    <div
                      className={[
                        'grid transition-[grid-template-rows,opacity] duration-250 ease-out',
                        mobileWordListOpen
                          ? 'grid-rows-[1fr] opacity-100'
                          : 'grid-rows-[0fr] opacity-0 lg:grid-rows-[1fr] lg:opacity-100',
                      ].join(' ')}
                    >
                    <div className="overflow-hidden">
                    <div
                      className={
                        mobileWordListOpen
                          ? 'mt-3 pt-3 border-t border-slate-100 space-y-3.5 lg:mt-0 lg:pt-0 lg:border-t-0'
                          : 'space-y-3.5'
                      }
                    >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="hidden lg:inline font-display text-base font-extrabold text-[#1E293B]">
                      {t(lang, 'quiz.unitWordsTitle', { unit: activeUnit?.index ?? 1 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setShowWordListMeanings((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-600 cursor-pointer"
                    >
                      {showWordListMeanings ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {showWordListMeanings
                          ? t(lang, 'quiz.hideMeanings')
                          : t(lang, 'quiz.showMeanings')}
                      </span>
                    </button>
                  </div>

                  {/* Mastery Summary Pills */}
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-emerald-700 tabular-nums">
                        {unitMasteryStats.mastered}
                      </div>
                      <div className="text-[10px] font-extrabold text-emerald-600 truncate">
                        {t(lang, 'quiz.statusMastered')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200/80 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-amber-700 tabular-nums">
                        {unitMasteryStats.notMastered}
                      </div>
                      <div className="text-[10px] font-extrabold text-amber-600 truncate">
                        {t(lang, 'quiz.statusNotMastered')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-slate-600 tabular-nums">
                        {unitMasteryStats.unseen}
                      </div>
                      <div className="text-[10px] font-extrabold text-slate-500 truncate">
                        {t(lang, 'quiz.statusUnseen')}
                      </div>
                    </div>
                  </div>

                  {/* Scrollable Unit Word List */}
                  <div className="max-h-[380px] overflow-y-auto pr-1 divide-y divide-slate-100">
                    {unitEntries.map((entry) => {
                      const card = progress.cards[entry.id];
                      const status = card?.status ?? 'new';
                      const isCurrent = currentQuestion?.entry.id === entry.id;
                      const hasMistakes = (card?.wrongCount ?? 0) > 0 && status !== 'mastered';
                      return (
                        <div
                          key={entry.id}
                          className={[
                            'flex items-center justify-between gap-2 py-2 px-2 rounded-xl transition-colors',
                            isCurrent ? 'bg-orange-50/90' : '',
                          ].join(' ')}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-hanzi font-bold text-base text-[#1E293B]">
                                {entry.hanzi}
                              </span>
                              {showWordListMeanings && (
                                <span className="text-[11px] font-bold text-slate-400 truncate">
                                  {entry.pinyin}
                                </span>
                              )}
                            </div>
                            {showWordListMeanings && (
                              <div className="text-[11px] font-semibold text-slate-600 truncate">
                                {getDisplayMeaning(entry, lang)}
                              </div>
                            )}
                          </div>
                          <span
                            className={[
                              'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold border',
                              status === 'mastered'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : hasMistakes
                                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                                  : status === 'learning'
                                    ? 'bg-amber-50 border-amber-200 text-amber-700'
                                    : 'bg-slate-50 border-slate-200 text-slate-500',
                            ].join(' ')}
                          >
                            {status === 'mastered'
                              ? t(lang, 'quiz.statusMastered')
                              : status === 'learning'
                                ? t(lang, 'quiz.statusNotMastered')
                                : t(lang, 'quiz.statusUnseen')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                    </div>
                    </div>
                    </div>
                </Card25D>
              </aside>
              )}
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

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {subTab === 'mixed' ? (
                    <>
                      <Button25D
                        color="mint"
                        size="lg"
                        onClick={() => {
                          soundEngine.playPop();
                          startMixedRound();
                        }}
                      >
                        <Shuffle className="w-4 h-4" />
                        <span>{t(lang, 'quiz.mixedNewRound')}</span>
                      </Button25D>
                      <Button25D
                        color="white"
                        size="lg"
                        onClick={() => {
                          soundEngine.playPop();
                          setMixedActive(false);
                        }}
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>{t(lang, 'quiz.mixedChangeSelection')}</span>
                      </Button25D>
                    </>
                  ) : (
                    <>
                      {unmasteredUnitEntries.length > 0 && unmasteredUnitEntries.length < unitEntries.length && (
                        <Button25D
                          color="mint"
                          size="lg"
                          onClick={() => {
                            soundEngine.playPop();
                            startNewQuickRound(true);
                          }}
                        >
                          <Zap className="w-4 h-4" />
                          <span>
                            {t(lang, 'quiz.practiceWeakWords', { count: unmasteredUnitEntries.length })}
                          </span>
                        </Button25D>
                      )}

                      <Button25D
                        color="coral"
                        size="lg"
                        onClick={() => {
                          soundEngine.playPop();
                          startNewQuickRound(false);
                        }}
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{t(lang, 'quiz.playAgain')}</span>
                      </Button25D>

                      {activeUnit && activeUnit.index < decks.length && (
                        <Button25D
                          color="sky"
                          size="lg"
                          onClick={() => {
                            soundEngine.playPop();
                            const nextUnit = activeUnit.index + 1;
                            setLocalUnitNumber(nextUnit);
                            onSelectUnitNumber?.(nextUnit);
                          }}
                        >
                          <span>{t(lang, 'quiz.nextUnit', { unit: activeUnit.index + 1 })}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Button25D>
                      )}
                    </>
                  )}
                </div>
              </Card25D>
            </motion.div>
          )}
        </>
      )}

      {/* MODE B: POP MATCH */}
      {subTab === 'match' && (
        <>
          {!isMatchComplete ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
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

                {/* Tactile 2.5D Tile Grid (3x4 compact on mobile, 4x3 on desktop — fits 1 screen!) */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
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
                        'relative min-h-[74px] sm:min-h-[96px] p-1.5 sm:p-2.5 rounded-2xl border-2 border-b-[4px] flex flex-col items-center justify-center text-center gap-0.5 transition-all duration-150 select-none',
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
                          className="w-3.5 h-3.5 text-emerald-500 absolute top-1.5 right-1.5"
                          aria-hidden="true"
                        />
                      )}

                      {tile.side === 'hanzi' ? (
                        <>
                          <span className="font-hanzi font-bold text-lg sm:text-2xl leading-tight">
                            {tile.label}
                          </span>
                          {showPinyin && tile.sublabel && (
                            <span className="text-[10px] sm:text-xs font-bold text-slate-500 leading-tight">
                              {tile.sublabel}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[11px] sm:text-xs font-bold leading-tight line-clamp-3">
                          {tile.label}
                        </span>
                      )}
                    </button>
                  );
                })}
                </div>
              </div>

              {/* Right Widescreen Unit Word List for Pop Match (same as Quick Quiz!) */}
              <aside className="flex flex-col gap-4">
                <Card25D className="p-3.5 sm:p-5">
                  {/* Mobile Compact Accordion Toggle Header (always open on desktop lg+) */}
                  <button
                    type="button"
                    aria-expanded={mobileWordListOpen}
                    onClick={() => {
                      soundEngine.playPop();
                      setMobileWordListOpen((prev) => !prev);
                    }}
                    className="lg:hidden w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 border border-violet-200 text-violet-600">
                        <ListChecks className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-sm font-extrabold text-[#1E293B] truncate">
                          {t(lang, 'quiz.unitWordsTitle', { unit: activeUnit?.index ?? 1 })}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-extrabold tabular-nums">
                          <span className="text-emerald-600">{unitMasteryStats.mastered} {t(lang, 'quiz.statusMastered').toLowerCase()}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-amber-600">{unitMasteryStats.notMastered} {t(lang, 'quiz.statusNotMastered').toLowerCase()}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-slate-500">{unitMasteryStats.unseen} {t(lang, 'quiz.statusUnseen').toLowerCase()}</span>
                        </div>
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-slate-500 transition-transform duration-200 ${mobileWordListOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  <div
                    className={[
                      'grid transition-[grid-template-rows,opacity] duration-250 ease-out',
                      mobileWordListOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 lg:grid-rows-[1fr] lg:opacity-100',
                    ].join(' ')}
                  >
                  <div className="overflow-hidden">
                  <div
                    className={
                      mobileWordListOpen
                        ? 'mt-3 pt-3 border-t border-slate-100 space-y-3.5 lg:mt-0 lg:pt-0 lg:border-t-0'
                        : 'space-y-3.5'
                    }
                  >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="hidden lg:inline font-display text-base font-extrabold text-[#1E293B]">
                      {t(lang, 'quiz.unitWordsTitle', { unit: activeUnit?.index ?? 1 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setShowWordListMeanings((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-600 cursor-pointer"
                    >
                      {showWordListMeanings ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {showWordListMeanings
                          ? t(lang, 'quiz.hideMeanings')
                          : t(lang, 'quiz.showMeanings')}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-emerald-700 tabular-nums">
                        {unitMasteryStats.mastered}
                      </div>
                      <div className="text-[10px] font-extrabold text-emerald-600 truncate">
                        {t(lang, 'quiz.statusMastered')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200/80 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-amber-700 tabular-nums">
                        {unitMasteryStats.notMastered}
                      </div>
                      <div className="text-[10px] font-extrabold text-amber-600 truncate">
                        {t(lang, 'quiz.statusNotMastered')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 py-1.5 px-1">
                      <div className="font-display text-sm font-extrabold text-slate-600 tabular-nums">
                        {unitMasteryStats.unseen}
                      </div>
                      <div className="text-[10px] font-extrabold text-slate-500 truncate">
                        {t(lang, 'quiz.statusUnseen')}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-[275px] overflow-y-auto pr-1 divide-y divide-slate-100">
                    {unitEntries.map((entry) => {
                      const card = progress.cards[entry.id];
                      const status = card?.status ?? 'new';
                      const hasMistakes = (card?.wrongCount ?? 0) > 0 && status !== 'mastered';
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 py-2 px-2 rounded-xl"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-hanzi font-bold text-base text-[#1E293B]">
                                {entry.hanzi}
                              </span>
                              {showWordListMeanings && (
                                <span className="text-[11px] font-bold text-slate-400 truncate">
                                  {entry.pinyin}
                                </span>
                              )}
                            </div>
                            {showWordListMeanings && (
                              <div className="text-[11px] font-semibold text-slate-600 truncate">
                                {getDisplayMeaning(entry, lang)}
                              </div>
                            )}
                          </div>
                          <span
                            className={[
                              'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold border',
                              status === 'mastered'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : hasMistakes
                                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                                  : status === 'learning'
                                    ? 'bg-amber-50 border-amber-200 text-amber-700'
                                    : 'bg-slate-50 border-slate-200 text-slate-500',
                            ].join(' ')}
                          >
                            {status === 'mastered'
                              ? t(lang, 'quiz.statusMastered')
                              : status === 'learning'
                                ? t(lang, 'quiz.statusNotMastered')
                                : t(lang, 'quiz.statusUnseen')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  </div>
                  </div>
                  </div>
                </Card25D>
              </aside>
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

                <div className="flex flex-wrap items-center justify-center gap-2.5">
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

                  {activeUnit && activeUnit.index < decks.length && (
                    <Button25D
                      color="sky"
                      size="lg"
                      onClick={() => {
                        soundEngine.playPop();
                        const nextUnit = activeUnit.index + 1;
                        setLocalUnitNumber(nextUnit);
                        onSelectUnitNumber?.(nextUnit);
                      }}
                    >
                      <span>{t(lang, 'quiz.nextUnit', { unit: activeUnit.index + 1 })}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button25D>
                  )}
                </div>
              </Card25D>
            </motion.div>
          )}
        </>
      )}

      {/* Unified Lesson & Personal Deck Browser (hidden on Mixed Test builder for clean focus) */}
      {subTab !== 'mixed' && (
        <LessonBrowser
          lang={lang}
          hskEntries={hskEntries ?? entries}
          progress={progress}
          activeUnitNumber={activeUnit?.index ?? 1}
          isCustomDeckActive={Boolean(activeCustomDeckId)}
          activeCustomDeckId={activeCustomDeckId}
          personalDecks={personalDecks}
          personalFolders={personalFolders}
          onSelectHskUnit={(unitIdx) => {
            setLocalUnitNumber(unitIdx);
            onSelectUnitNumber?.(unitIdx);
          }}
          onStudyPersonalDeck={onStudyPersonalDeck}
          onOpenCustomDecks={onOpenCustomDecks}
        />
      )}
    </section>
  );
}
