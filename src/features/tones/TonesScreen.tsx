import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Check,
  Eraser,
  Headphones,
  RotateCcw,
  Sparkles,
  Trophy,
  Turtle,
  Volume2,
  X,
} from 'lucide-react';
import type { ToneNumber, VocabEntry } from '../../data/types';
import { getDisplayMeaning } from '../../data/vocabLoader';
import { splitIntoDecks } from '../../engine/srs';
import {
  generateListeningQuestions,
  generateToneQuestions,
  type ListeningQuestion,
} from '../../engine/toneFilter';
import type { ProgressState } from '../../storage/progressStore';
import type { TeacherDeck } from '../../storage/teacherStore';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { LessonBrowser } from '../../components/LessonBrowser';
import { TONE_COLORS, TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface TonesScreenProps {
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

type TonesSubTab = 'trainer' | 'listening';

const ROUND_SIZE = 10;

interface ToneMeta {
  tone: 1 | 2 | 3 | 4;
  labelKey: string;
  color: string;
  borderColor: string;
  bgTint: string;
  path: string;
}

const TONE_OPTIONS: readonly ToneMeta[] = [
  {
    tone: 1,
    labelKey: 'tones.tone1',
    color: '#EF4444',
    borderColor: '#DC2626',
    bgTint: 'bg-[#FEF2F2] hover:bg-[#FEE2E2]',
    path: 'M 8 10 L 56 10',
  },
  {
    tone: 2,
    labelKey: 'tones.tone2',
    color: '#D97706',
    borderColor: '#B45309',
    bgTint: 'bg-[#FFFBEB] hover:bg-[#FEF3C7]',
    path: 'M 8 28 Q 30 22 56 8',
  },
  {
    tone: 3,
    labelKey: 'tones.tone3',
    color: '#059669',
    borderColor: '#047857',
    bgTint: 'bg-[#ECFDF5] hover:bg-[#D1FAE5]',
    path: 'M 8 16 Q 28 33 56 12',
  },
  {
    tone: 4,
    labelKey: 'tones.tone4',
    color: '#0284C7',
    borderColor: '#0369A1',
    bgTint: 'bg-[#F0F9FF] hover:bg-[#E0F2FE]',
    path: 'M 8 8 Q 32 16 56 28',
  },
];

function ToneContourSvg({ path, color, className = 'w-14 h-9' }: { path: string; color: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d={path}
        stroke={color}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TonesScreen({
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
}: TonesScreenProps): React.JSX.Element {
  const { lang, toneColors, autoPlayTts } = progress.preferences;

  const decks = useMemo(() => splitIntoDecks(entries, 20), [entries]);
  const [localUnitNumber, setLocalUnitNumber] = useState<number>(activeUnitNumber ?? 1);
  const currentUnitNumber = activeUnitNumber ?? localUnitNumber;
  const activeUnit = useMemo(
    () => decks.find((d) => d.index === currentUnitNumber) ?? decks[0] ?? null,
    [decks, currentUnitNumber],
  );
  const unitEntries = useMemo(
    () => (activeUnit && activeUnit.entries.length > 0 ? activeUnit.entries : entries),
    [activeUnit, entries],
  );

  const entriesSignature = `${entries.length}:${entries[0]?.id ?? ''}:${entries[entries.length - 1]?.id ?? ''}:u${activeUnit?.index ?? 1}`;
  const prevSignatureRef = useRef(entriesSignature);

  const [subTab, setSubTab] = useState<TonesSubTab>('trainer');

  // --- Tone Trainer State ---
  const [toneQuestions, setToneQuestions] = useState<VocabEntry[]>(() =>
    generateToneQuestions(unitEntries, ROUND_SIZE),
  );
  const [trainerIndex, setTrainerIndex] = useState(0);
  const [selectedTones, setSelectedTones] = useState<ToneNumber[]>([]);
  const [trainerResult, setTrainerResult] = useState<'correct' | 'wrong' | null>(null);
  const [trainerCorrectCount, setTrainerCorrectCount] = useState(0);
  const [trainerXp, setTrainerXp] = useState(0);
  const [trainerComplete, setTrainerComplete] = useState(false);

  // --- Listening Quiz State ---
  const [listeningQuestions, setListeningQuestions] = useState<ListeningQuestion[]>(() =>
    generateListeningQuestions(unitEntries, ROUND_SIZE),
  );
  const [listeningIndex, setListeningIndex] = useState(0);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
  const [listeningCorrectCount, setListeningCorrectCount] = useState(0);
  const [listeningXp, setListeningXp] = useState(0);
  const [listeningComplete, setListeningComplete] = useState(false);

  const startNewTrainerRound = useCallback(() => {
    setToneQuestions(generateToneQuestions(unitEntries, ROUND_SIZE));
    setTrainerIndex(0);
    setSelectedTones([]);
    setTrainerResult(null);
    setTrainerCorrectCount(0);
    setTrainerXp(0);
    setTrainerComplete(false);
  }, [unitEntries]);

  const startNewListeningRound = useCallback(() => {
    setListeningQuestions(generateListeningQuestions(unitEntries, ROUND_SIZE));
    setListeningIndex(0);
    setSelectedOptionIndex(null);
    setListeningCorrectCount(0);
    setListeningXp(0);
    setListeningComplete(false);
  }, [unitEntries]);

  useEffect(() => {
    if (prevSignatureRef.current !== entriesSignature) {
      prevSignatureRef.current = entriesSignature;
      startNewTrainerRound();
      startNewListeningRound();
    }
  }, [entriesSignature, startNewTrainerRound, startNewListeningRound]);

  const speakWord = useCallback(
    (hanzi: string, speed: 'normal' | 'slow') => {
      const ok = ttsEngine.speakChinese(hanzi, speed);
      if (!ok) {
        onTtsUnavailable?.();
      }
    },
    [onTtsUnavailable],
  );

  const currentTrainerEntry = toneQuestions[trainerIndex] ?? null;
  const currentListeningQuestion = listeningQuestions[listeningIndex] ?? null;

  // Optional auto-play TTS when moving to a new question
  useEffect(() => {
    if (!autoPlayTts) {
      return;
    }
    if (subTab === 'trainer' && currentTrainerEntry && !trainerComplete) {
      ttsEngine.speakChinese(currentTrainerEntry.hanzi, 'normal');
    } else if (subTab === 'listening' && currentListeningQuestion && !listeningComplete) {
      ttsEngine.speakChinese(currentListeningQuestion.entry.hanzi, 'normal');
    }
  }, [
    autoPlayTts,
    subTab,
    currentTrainerEntry,
    trainerComplete,
    currentListeningQuestion,
    listeningComplete,
  ]);

  const handleSelectTone = (tone: 1 | 2 | 3 | 4) => {
    if (!currentTrainerEntry || trainerResult !== null) {
      return;
    }
    const targetLen = currentTrainerEntry.tones.length;
    if (selectedTones.length >= targetLen) {
      return;
    }

    const next = [...selectedTones, tone];
    setSelectedTones(next);

    if (next.length === targetLen) {
      const isCorrect = currentTrainerEntry.tones.every((expected, idx) => expected === next[idx]);
      const xpDelta = isCorrect ? 10 : 2;
      setTrainerResult(isCorrect ? 'correct' : 'wrong');
      if (isCorrect) {
        setTrainerCorrectCount((prev) => prev + 1);
        soundEngine.playCorrect();
      } else {
        soundEngine.playWrong();
      }
      setTrainerXp((prev) => prev + xpDelta);
      onRecordPractice(currentTrainerEntry.id, isCorrect, xpDelta);
    } else {
      soundEngine.playPop();
    }
  };

  const handleClearTones = () => {
    if (trainerResult !== null) {
      return;
    }
    setSelectedTones([]);
  };

  const handleNextTrainer = () => {
    if (trainerIndex + 1 >= toneQuestions.length) {
      setTrainerComplete(true);
      soundEngine.playVictory();
    } else {
      setTrainerIndex((prev) => prev + 1);
      setSelectedTones([]);
      setTrainerResult(null);
    }
  };

  const handleSelectListeningOption = (optionIdx: number) => {
    if (!currentListeningQuestion || selectedOptionIndex !== null) {
      return;
    }

    setSelectedOptionIndex(optionIdx);
    const isCorrect = optionIdx === currentListeningQuestion.correctIndex;
    const xpDelta = isCorrect ? 10 : 2;

    if (isCorrect) {
      setListeningCorrectCount((prev) => prev + 1);
      soundEngine.playCorrect();
    } else {
      soundEngine.playWrong();
    }
    setListeningXp((prev) => prev + xpDelta);
    onRecordPractice(currentListeningQuestion.entry.id, isCorrect, xpDelta);
  };

  const handleNextListening = () => {
    if (listeningIndex + 1 >= listeningQuestions.length) {
      setListeningComplete(true);
      soundEngine.playVictory();
    } else {
      setListeningIndex((prev) => prev + 1);
      setSelectedOptionIndex(null);
    }
  };

  const renderRoundSummary = (
    correct: number,
    total: number,
    xp: number,
    onRestart: () => void,
  ) => {
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    return (
      <Card25D className="p-8 text-center max-w-xl mx-auto">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#FEF3C7] border-2 border-[#F59E0B] flex items-center justify-center text-[#D97706]">
          <Trophy className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl font-extrabold text-slate-800 mb-6">
          {t(lang, 'quiz.roundComplete')}
        </h2>
        <div className="grid grid-cols-2 gap-4 mb-7">
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-emerald-700 mb-1">
              {t(lang, 'quiz.accuracy')}
            </div>
            <div className="font-display text-3xl font-extrabold text-emerald-600">
              {accuracy}%
            </div>
          </div>
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-amber-700 mb-1">
              {t(lang, 'quiz.xpEarned')}
            </div>
            <div className="font-display text-3xl font-extrabold text-amber-600">
              +{xp} XP
            </div>
          </div>
        </div>
        <Button25D color="coral" size="lg" onClick={onRestart}>
          <RotateCcw className="w-5 h-5" />
          {t(lang, 'quiz.playAgain')}
        </Button25D>
      </Card25D>
    );
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5">
      {/* Top 2-pill sub-tab switcher (full-width on mobile, centered on desktop) */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label={t(lang, 'nav.tones')}
          className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-2 p-1.5 rounded-2xl bg-white/90 border-2 border-slate-200 shadow-sm"
        >
          <Button25D
            size="sm"
            color={subTab === 'trainer' ? 'coral' : 'white'}
            aria-pressed={subTab === 'trainer'}
            onClick={() => setSubTab('trainer')}
            className="w-full sm:w-auto"
          >
            <AudioLines className="w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'tones.toneTrainer')}</span>
          </Button25D>
          <Button25D
            size="sm"
            color={subTab === 'listening' ? 'sky' : 'white'}
            aria-pressed={subTab === 'listening'}
            onClick={() => setSubTab('listening')}
            className="w-full sm:w-auto"
          >
            <Headphones className="w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'tones.listeningQuiz')}</span>
          </Button25D>
        </div>
      </div>

      {/* Mode A: Tone Trainer */}
      {subTab === 'trainer' && (
        <>
          {toneQuestions.length === 0 ? (
            <Card25D className="p-8 text-center">
              <p className="text-slate-600 font-semibold text-base">
                {t(lang, 'tones.noEligibleWords')}
              </p>
            </Card25D>
          ) : trainerComplete ? (
            renderRoundSummary(
              trainerCorrectCount,
              toneQuestions.length,
              trainerXp,
              startNewTrainerRound,
            )
          ) : currentTrainerEntry ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px] gap-4 sm:gap-6 items-start">
              <Card25D className="p-4 sm:p-7 space-y-4 sm:space-y-6">
              {/* Progress bar header */}
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold">
                  {t(lang, 'quiz.questionProgress', {
                    current: trainerIndex + 1,
                    total: toneQuestions.length,
                  })}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-xs sm:text-sm font-bold">
                  <Sparkles className="w-4 h-4" />+{trainerXp} XP
                </span>
              </div>

              {/* Prompt & Audio Controls */}
              <div className="text-center space-y-3 sm:space-y-4">
                <p className="text-slate-600 font-semibold text-xs sm:text-base">
                  {t(lang, 'tones.listenPrompt')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                  <Button25D
                    color="coral"
                    size="md"
                    onClick={() => speakWord(currentTrainerEntry.hanzi, 'normal')}
                  >
                    <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    {t(lang, 'study.listenNormal')}
                  </Button25D>
                  <Button25D
                    color="sunny"
                    size="md"
                    onClick={() => speakWord(currentTrainerEntry.hanzi, 'slow')}
                  >
                    <Turtle className="w-4 h-4 sm:w-5 sm:h-5" />
                    {t(lang, 'study.listenSlow')}
                  </Button25D>
                </div>
              </div>

              {/* Tone Slots */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-4">
                {currentTrainerEntry.tones.map((expectedTone, slotIdx) => {
                  const picked = selectedTones[slotIdx];
                  const pickedMeta = TONE_OPTIONS.find((m) => m.tone === picked);
                  const isGraded = trainerResult !== null;
                  const slotCorrect = isGraded && picked === expectedTone;

                  return (
                    <div
                      key={slotIdx}
                      data-testid={`tone-slot-${slotIdx}`}
                      className={[
                        'w-16 h-16 sm:w-24 sm:h-24 rounded-2xl border-2 border-b-4 flex flex-col items-center justify-center transition-all',
                        isGraded
                          ? slotCorrect
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                            : 'bg-rose-50 border-rose-400 text-rose-700'
                          : pickedMeta
                            ? 'bg-white border-slate-300 shadow-sm'
                            : 'bg-slate-50 border-dashed border-slate-300 text-slate-400',
                      ].join(' ')}
                    >
                      {pickedMeta ? (
                        <>
                          <ToneContourSvg
                            path={pickedMeta.path}
                            color={pickedMeta.color}
                            className="w-12 h-8"
                          />
                          <span
                            className="font-display font-extrabold text-sm"
                            style={{ color: TONE_COLORS[pickedMeta.tone] }}
                          >
                            T{pickedMeta.tone}
                          </span>
                        </>
                      ) : (
                        <span className="font-display text-2xl font-bold">_</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Reveal Answer Card after grading */}
              {trainerResult !== null && (
                <div
                  data-testid="trainer-reveal"
                  className={[
                    'rounded-2xl p-5 border-2 text-center space-y-2',
                    trainerResult === 'correct'
                      ? 'bg-emerald-50/90 border-emerald-300'
                      : 'bg-rose-50/90 border-rose-300',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'inline-flex items-center gap-1.5 font-display font-extrabold text-base',
                      trainerResult === 'correct' ? 'text-emerald-700' : 'text-rose-700',
                    ].join(' ')}
                  >
                    {trainerResult === 'correct' ? (
                      <Check className="w-5 h-5" />
                    ) : (
                      <X className="w-5 h-5" />
                    )}
                    {trainerResult === 'correct'
                      ? t(lang, 'tones.correctTone')
                      : t(lang, 'tones.wrongTone')}
                  </div>

                  <div className="font-hanzi text-5xl font-bold text-slate-900 pt-1">
                    {currentTrainerEntry.hanzi}
                  </div>
                  <div className="text-xl">
                    <TonePinyin
                      pinyin={currentTrainerEntry.pinyin}
                      tones={currentTrainerEntry.tones}
                      colored={toneColors}
                    />
                  </div>
                  <div className="text-slate-700 font-semibold text-base">
                    {getDisplayMeaning(currentTrainerEntry, lang)}
                  </div>
                </div>
              )}

              {/* 4 Tactile Tone Contour Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {TONE_OPTIONS.map((item) => (
                  <button
                    key={item.tone}
                    type="button"
                    disabled={trainerResult !== null}
                    onClick={() => handleSelectTone(item.tone)}
                    style={{
                      borderColor: item.borderColor,
                    }}
                    className={[
                      'flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl border-2 border-b-[5px]',
                      'transition-all duration-100 cursor-pointer select-none',
                      'active:translate-y-[3px] active:border-b-2',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A59]/60 focus-visible:ring-offset-2',
                      'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:active:border-b-[5px]',
                      item.bgTint,
                    ].join(' ')}
                  >
                    <ToneContourSvg path={item.path} color={item.color} />
                    <span
                      className="font-display font-extrabold text-sm text-center leading-tight"
                      style={{ color: item.color }}
                    >
                      {t(lang, item.labelKey)}
                    </span>
                  </button>
                ))}
              </div>

              {/* Bottom Action Row: Clear or Next */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <Button25D
                  color="white"
                  size="sm"
                  disabled={selectedTones.length === 0 || trainerResult !== null}
                  onClick={handleClearTones}
                >
                  <Eraser className="w-4 h-4" />
                  {t(lang, 'tones.clear')}
                </Button25D>

                {trainerResult !== null && (
                  <Button25D color="mint" size="md" onClick={handleNextTrainer}>
                    {t(lang, 'tones.next')}
                    <ArrowRight className="w-4 h-4" />
                  </Button25D>
                )}
              </div>
              </Card25D>

              {/* Right Widescreen 4-Tone Quick Guide */}
              <aside className="hidden lg:flex flex-col gap-4">
                <Card25D className="p-5 space-y-3.5">
                  <h3 className="font-display text-base font-extrabold text-[#1E293B]">
                    {t(lang, 'tones.toneTrainer')}
                  </h3>
                  <div className="space-y-2">
                    {[
                      { num: 1, mark: 'ā', color: 'text-[#EF4444] bg-red-50 border-red-200', label: t(lang, 'tones.tone1') },
                      { num: 2, mark: 'á', color: 'text-[#D97706] bg-amber-50 border-amber-200', label: t(lang, 'tones.tone2') },
                      { num: 3, mark: 'ǎ', color: 'text-[#059669] bg-emerald-50 border-emerald-200', label: t(lang, 'tones.tone3') },
                      { num: 4, mark: 'à', color: 'text-[#0284C7] bg-sky-50 border-sky-200', label: t(lang, 'tones.tone4') },
                    ].map((tone) => (
                      <div
                        key={tone.num}
                        className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${tone.color}`}
                      >
                        <span className="font-display text-xl font-extrabold w-6 text-center">
                          {tone.mark}
                        </span>
                        <span className="text-xs font-extrabold">{tone.label}</span>
                      </div>
                    ))}
                  </div>
                </Card25D>
              </aside>
            </div>
          ) : null}
        </>
      )}

      {/* Mode B: Listening Quiz */}
      {subTab === 'listening' && (
        <>
          {listeningQuestions.length === 0 ? (
            <Card25D className="p-8 text-center">
              <p className="text-slate-600 font-semibold text-base">
                {t(lang, 'tones.noEligibleWords')}
              </p>
            </Card25D>
          ) : listeningComplete ? (
            renderRoundSummary(
              listeningCorrectCount,
              listeningQuestions.length,
              listeningXp,
              startNewListeningRound,
            )
          ) : currentListeningQuestion ? (
            <Card25D className="p-6 sm:p-8 space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-sm font-bold">
                  {t(lang, 'quiz.questionProgress', {
                    current: listeningIndex + 1,
                    total: listeningQuestions.length,
                  })}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-sm font-bold">
                  <Sparkles className="w-4 h-4" />+{listeningXp} XP
                </span>
              </div>

              {/* Audio Controls */}
              <div className="text-center space-y-4">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button25D
                    color="sky"
                    size="md"
                    onClick={() => speakWord(currentListeningQuestion.entry.hanzi, 'normal')}
                  >
                    <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    {t(lang, 'study.listenNormal')}
                  </Button25D>
                  <Button25D
                    color="sunny"
                    size="md"
                    onClick={() => speakWord(currentListeningQuestion.entry.hanzi, 'slow')}
                  >
                    <Turtle className="w-4 h-4 sm:w-5 sm:h-5" />
                    {t(lang, 'study.listenSlow')}
                  </Button25D>
                </div>
              </div>

              {/* 4 Hanzi Option Cards */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                {currentListeningQuestion.options.map((option, idx) => {
                  const isAnswered = selectedOptionIndex !== null;
                  const isCorrectOpt = idx === currentListeningQuestion.correctIndex;
                  const isPicked = idx === selectedOptionIndex;

                  let buttonColor: 'white' | 'mint' | 'coral' = 'white';
                  if (isAnswered) {
                    if (isCorrectOpt) {
                      buttonColor = 'mint';
                    } else if (isPicked) {
                      buttonColor = 'coral';
                    }
                  }

                  return (
                    <Button25D
                      key={option.id}
                      data-testid="listening-option"
                      color={buttonColor}
                      size="md"
                      fullWidth
                      disabled={isAnswered}
                      onClick={() => handleSelectListeningOption(idx)}
                      className="min-h-[68px] sm:min-h-[84px] flex-col py-3 sm:py-4"
                    >
                      <span className="font-hanzi text-2xl sm:text-4xl font-bold leading-none">
                        {option.hanzi}
                      </span>
                    </Button25D>
                  );
                })}
              </div>

              {/* Reveal Pinyin & Meaning on Answer */}
              {selectedOptionIndex !== null && (
                <div
                  data-testid="listening-reveal"
                  className={[
                    'rounded-2xl p-4 border-2 flex flex-col sm:flex-row items-center justify-between gap-4',
                    selectedOptionIndex === currentListeningQuestion.correctIndex
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-rose-50 border-rose-300',
                  ].join(' ')}
                >
                  <div className="text-center sm:text-left space-y-1">
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <span className="font-hanzi text-2xl font-bold text-slate-900">
                        {currentListeningQuestion.entry.hanzi}
                      </span>
                      <TonePinyin
                        pinyin={currentListeningQuestion.entry.pinyin}
                        tones={currentListeningQuestion.entry.tones}
                        colored={toneColors}
                        className="text-lg"
                      />
                    </div>
                    <p className="text-slate-700 font-semibold text-sm">
                      {getDisplayMeaning(currentListeningQuestion.entry, lang)}
                    </p>
                  </div>

                  <Button25D color="mint" size="md" onClick={handleNextListening}>
                    {t(lang, 'tones.next')}
                    <ArrowRight className="w-4 h-4" />
                  </Button25D>
                </div>
              )}
            </Card25D>
          ) : null}
        </>
      )}

      {/* Unified Lesson & Personal Deck Browser (HSK lessons ALWAYS stay visible!) */}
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
    </div>
  );
}
