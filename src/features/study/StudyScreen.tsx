import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Gauge,
  ListChecks,
  PenTool,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { VocabEntry } from '../../data/types';
import { formatHskLabel, getDisplayMeaning } from '../../data/vocabLoader';
import { getDueVocabIds, splitIntoDecks, type SrsRating } from '../../engine/srs';
import type { ProgressState } from '../../storage/progressStore';
import type { TeacherDeck } from '../../storage/teacherStore';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { LessonBrowser } from '../../components/LessonBrowser';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface StudyScreenProps {
  entries: VocabEntry[];
  hskEntries?: VocabEntry[];
  progress: ProgressState;
  activeUnitNumber?: number;
  onSelectUnitNumber?: (unit: number) => void;
  onRateCard: (vocabId: string, rating: SrsRating) => void;
  onJumpToWriting: (entry: VocabEntry) => void;
  onToggleShowPinyin: () => void;
  onOpenCustomDecks?: () => void;
  personalDecks?: TeacherDeck[];
  personalFolders?: string[];
  activeCustomDeckId?: string | null;
  onStudyPersonalDeck?: (deck: TeacherDeck) => void;
  onTtsUnavailable?: () => void;
}

type QueueSelection = 'due' | `deck:${number}`;

const FLIP_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 24,
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

function getHanziSizeClass(hanzi: string): string {
  const len = Array.from(hanzi).length;
  if (len <= 2) return 'text-6xl sm:text-8xl';
  if (len === 3) return 'text-5xl sm:text-7xl';
  return 'text-4xl sm:text-6xl';
}

export function StudyScreen({
  entries,
  hskEntries,
  progress,
  activeUnitNumber,
  onSelectUnitNumber,
  onRateCard,
  onJumpToWriting,
  onToggleShowPinyin,
  onOpenCustomDecks,
  personalDecks = [],
  personalFolders = [],
  activeCustomDeckId = null,
  onStudyPersonalDeck,
  onTtsUnavailable,
}: StudyScreenProps): React.JSX.Element {
  const { lang, showPinyin, toneColors } = progress.preferences;

  const entryMap = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    for (const entry of entries) {
      map.set(entry.id, entry);
    }
    return map;
  }, [entries]);

  const decks = useMemo(() => splitIntoDecks(entries, 20), [entries]);
  const dueIds = useMemo(
    () => getDueVocabIds(entries, progress.cards),
    [entries, progress.cards],
  );

  const entriesSignature = `${entries.length}:${entries[0]?.id ?? ''}:${entries[entries.length - 1]?.id ?? ''}`;
  const prevSignatureRef = useRef(entriesSignature);

  const [selection, setSelection] = useState<QueueSelection>(() => {
    if (activeUnitNumber !== undefined) return `deck:${activeUnitNumber}`;
    return dueIds.length > 0 ? 'due' : 'deck:1';
  });
  const [deckIndex, setDeckIndex] = useState(0);
  const [ratedDueIds, setRatedDueIds] = useState<Set<string>>(() => new Set());
  const [isFlipped, setIsFlipped] = useState(false);
  const [showSideMeanings, setShowSideMeanings] = useState(true);
  const [mobileWordListOpen, setMobileWordListOpen] = useState(false);

  // Reset session cleanly when switching HSK level (entries list changes)
  useEffect(() => {
    if (prevSignatureRef.current !== entriesSignature) {
      prevSignatureRef.current = entriesSignature;
      setSelection(
        activeUnitNumber !== undefined
          ? `deck:${activeUnitNumber}`
          : dueIds.length > 0
            ? 'due'
            : 'deck:1',
      );
      setDeckIndex(0);
      setRatedDueIds(new Set());
      setIsFlipped(false);
    }
  }, [entriesSignature, dueIds.length, activeUnitNumber]);

  const activeDeckNumber = selection.startsWith('deck:')
    ? Number(selection.slice(5))
    : null;

  const activeDeck = useMemo(
    () => (activeDeckNumber ? decks.find((d) => d.index === activeDeckNumber) ?? null : null),
    [decks, activeDeckNumber],
  );

  const remainingDueEntries = useMemo(() => {
    return dueIds
      .filter((id) => !ratedDueIds.has(id))
      .map((id) => entryMap.get(id))
      .filter((entry): entry is VocabEntry => entry !== undefined);
  }, [dueIds, ratedDueIds, entryMap]);

  const currentEntry: VocabEntry | null = useMemo(() => {
    if (selection === 'due') {
      return remainingDueEntries[0] ?? null;
    }
    if (!activeDeck) {
      return null;
    }
    return activeDeck.entries[deckIndex] ?? null;
  }, [selection, remainingDueEntries, activeDeck, deckIndex]);

  const progressStats = useMemo(() => {
    if (selection === 'due') {
      const done = ratedDueIds.size;
      const total = done + remainingDueEntries.length;
      return {
        current: total === 0 ? 0 : Math.min(done + 1, total),
        total,
        completed: done,
      };
    }
    const total = activeDeck?.entries.length ?? 0;
    return {
      current: total === 0 ? 0 : Math.min(deckIndex + 1, total),
      total,
      completed: Math.min(deckIndex, total),
    };
  }, [selection, ratedDueIds.size, remainingDueEntries.length, activeDeck, deckIndex]);

  const speakCurrent = useCallback(
    (speed: 'normal' | 'slow') => {
      if (!currentEntry) return;
      const ok = ttsEngine.speakChinese(currentEntry.hanzi, speed);
      if (!ok) {
        onTtsUnavailable?.();
      }
    },
    [currentEntry, onTtsUnavailable],
  );

  const handleFlip = useCallback(() => {
    if (!currentEntry) return;
    soundEngine.playFlip();
    setIsFlipped((prev) => !prev);
  }, [currentEntry]);

  const handleRate = useCallback(
    (rating: SrsRating) => {
      if (!currentEntry) return;
      if (rating === 'again') {
        soundEngine.playWrong();
      } else if (rating === 'easy') {
        soundEngine.playCorrect(1);
      } else {
        soundEngine.playCorrect(0);
      }

      const ratedId = currentEntry.id;
      onRateCard(ratedId, rating);
      setIsFlipped(false);

      if (selection === 'due') {
        setRatedDueIds((prev) => {
          const next = new Set(prev);
          next.add(ratedId);
          return next;
        });
      } else {
        setDeckIndex((prev) => prev + 1);
      }
    },
    [currentEntry, onRateCard, selection],
  );

  const handleSelectDue = useCallback(() => {
    soundEngine.playPop();
    setSelection('due');
    setRatedDueIds(new Set());
    setIsFlipped(false);
  }, []);

  const handleSelectDeck = useCallback(
    (index: number) => {
      soundEngine.playPop();
      setSelection(`deck:${index}`);
      setDeckIndex(0);
      setIsFlipped(false);
      onSelectUnitNumber?.(index);
    },
    [onSelectUnitNumber],
  );

  const handleReplayDeck = useCallback(() => {
    soundEngine.playPop();
    setDeckIndex(0);
    setIsFlipped(false);
  }, []);

  // Desktop keyboard shortcuts: Space flips, 1/2/3 rates when flipped, R/A replays normal TTS
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      if (!currentEntry) {
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        handleFlip();
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === 'r' || lower === 'a') {
        event.preventDefault();
        speakCurrent('normal');
        return;
      }

      if (!isFlipped) {
        return;
      }

      if (event.key === '1') {
        event.preventDefault();
        handleRate('again');
      } else if (event.key === '2') {
        event.preventDefault();
        handleRate('good');
      } else if (event.key === '3') {
        event.preventDefault();
        handleRate('easy');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentEntry, isFlipped, handleFlip, handleRate, speakCurrent]);

  const displayMeaning = currentEntry ? getDisplayMeaning(currentEntry, lang) : '';
  const englishGloss = currentEntry ? currentEntry.meaningEn.slice(0, 3).join('; ').trim() : '';
  const showEnglishSecondary =
    Boolean(currentEntry) &&
    lang === 'vi' &&
    Boolean(currentEntry?.meaningVi?.trim()) &&
    Boolean(englishGloss) &&
    englishGloss.toLowerCase() !== displayMeaning.toLowerCase();

  const progressPct =
    progressStats.total > 0
      ? Math.round((progressStats.completed / progressStats.total) * 100)
      : 100;

  const sideQueueEntries = useMemo(
    () => (selection === 'due' ? remainingDueEntries : activeDeck?.entries ?? []),
    [selection, remainingDueEntries, activeDeck],
  );

  const sideQueueStats = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let unseen = 0;
    for (const item of sideQueueEntries) {
      const st = progress.cards[item.id]?.status;
      if (st === 'mastered') mastered += 1;
      else if (st === 'learning') learning += 1;
      else unseen += 1;
    }
    return { mastered, learning, unseen };
  }, [sideQueueEntries, progress.cards]);

  return (
    <section className="w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 sm:gap-6 items-start">
      {/* Main Centered Flashcard Column (order-1 on mobile, left col on desktop) */}
      <div className="order-1 xl:col-start-1 xl:row-start-1 flex flex-col gap-4 min-w-0">
          {currentEntry && progressStats.total > 0 && (
            <div className="flex items-center gap-3 px-1">
              <div className="flex-1 h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FF7A59] to-[#FBBF24] transition-all duration-300"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
              <span className="text-xs font-extrabold text-slate-500 tabular-nums">
                {t(lang, 'study.cardProgress', {
                  current: progressStats.current,
                  total: progressStats.total,
                })}
              </span>
            </div>
          )}

          {currentEntry ? (
            <div className="flex flex-col gap-3.5 sm:gap-5">
              <div className="flex flex-col gap-3.5 sm:gap-5">
                <motion.div
                  key={`${currentEntry.id}-${isFlipped ? 'back' : 'front'}`}
                  initial={{ opacity: 0, rotateX: -10, scale: 0.98 }}
                  animate={{ opacity: 1, rotateX: 0, scale: 1 }}
                  transition={FLIP_SPRING}
                  style={{ transformPerspective: 1000 }}
                >
                  <div
                    data-testid="study-flashcard"
                    onClick={handleFlip}
                    className="cursor-pointer select-none"
                  >
                    <Card25D className="p-4 sm:p-7 h-[330px] sm:h-[400px] flex flex-col justify-between overflow-hidden transition-colors hover:border-slate-300">
                  {!isFlipped ? (
                    /* FRONT FACE */
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold tracking-wide">
                          {formatHskLabel(currentEntry.hsk)}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleShowPinyin();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
                        >
                          {showPinyin ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{t(lang, 'study.hidePinyin')}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t(lang, 'study.showPinyin')}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex-1 flex flex-col items-center justify-center text-center my-2 sm:my-4">
                        <div
                          className={[
                            'font-hanzi font-bold text-slate-900 leading-tight tracking-wide',
                            getHanziSizeClass(currentEntry.hanzi),
                          ].join(' ')}
                        >
                          {currentEntry.hanzi}
                        </div>

                        {showPinyin && (
                          <div className="mt-4">
                            <TonePinyin
                              pinyin={currentEntry.pinyin}
                              tones={currentEntry.tones}
                              colored={toneColors}
                              className="text-2xl sm:text-3xl justify-center"
                            />
                          </div>
                        )}

                        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('normal');
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl border-2 border-slate-200 border-b-[4px] border-b-slate-300 bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-700 text-sm font-bold transition-all cursor-pointer active:translate-y-[2px] active:border-b-2"
                          >
                            <Volume2 className="w-4 h-4 text-[#0284C7]" />
                            <span>{t(lang, 'study.listenNormal')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('slow');
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl border-2 border-slate-200 border-b-[4px] border-b-slate-300 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-700 text-sm font-bold transition-all cursor-pointer active:translate-y-[2px] active:border-b-2"
                          >
                            <Gauge className="w-4 h-4 text-[#D97706]" />
                            <span>{t(lang, 'study.listenSlow')}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-center gap-2 text-xs font-bold text-slate-400">
                        <span>{t(lang, 'study.tapToFlip')}</span>
                        <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-500">
                          Space
                        </kbd>
                      </div>
                    </>
                  ) : (
                    /* BACK FACE */
                    <>
                      <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3.5 border-b border-slate-100 shrink-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                          <span className="font-hanzi font-bold text-2xl sm:text-4xl text-slate-900 leading-tight">
                            {currentEntry.hanzi}
                          </span>
                          <TonePinyin
                            pinyin={currentEntry.pinyin}
                            tones={currentEntry.tones}
                            colored={toneColors}
                            className="text-base sm:text-2xl"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                          <button
                            type="button"
                            aria-label={t(lang, 'study.listenNormal')}
                            title={t(lang, 'study.listenNormal')}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('normal');
                            }}
                            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-[#0284C7] transition-colors cursor-pointer"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={t(lang, 'study.listenSlow')}
                            title={t(lang, 'study.listenSlow')}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('slow');
                            }}
                            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-[#D97706] transition-colors cursor-pointer"
                          >
                            <Gauge className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={t(lang, 'study.practiceWriting')}
                            title={t(lang, 'study.practiceWriting')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToWriting(currentEntry);
                            }}
                            className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-9 sm:px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-300 text-[#8B5CF6] text-xs font-extrabold transition-colors cursor-pointer"
                          >
                            <PenTool className="w-4 h-4 shrink-0" />
                            <span className="hidden sm:inline text-slate-700">
                              {t(lang, 'study.practiceWriting')}
                            </span>
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col py-2 px-1">
                        <div className="my-auto flex flex-col items-center text-center gap-2 sm:gap-3">
                        {currentEntry.hanViet && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 sm:py-1 rounded-full bg-violet-50 border border-violet-200/80 text-violet-700 text-[11px] sm:text-xs font-extrabold tracking-wider">
                            <span className="opacity-70 uppercase">{t(lang, 'study.hanViet')}:</span>
                            <span>{currentEntry.hanViet}</span>
                          </div>
                        )}

                        <p className="text-xl sm:text-3xl font-extrabold text-slate-800 leading-snug max-w-2xl">
                          {displayMeaning}
                        </p>

                        {showEnglishSecondary && (
                          <p className="text-xs sm:text-base font-semibold text-slate-500 max-w-xl">
                            {englishGloss}
                          </p>
                        )}

                        {(currentEntry.radical || (currentEntry.pos && currentEntry.pos.length > 0)) && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 mt-0.5 sm:mt-1">
                            {currentEntry.radical && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:py-1 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] sm:text-xs font-bold">
                                <span>{t(lang, 'study.radical')}:</span>
                                <span className="font-hanzi text-sm font-bold">
                                  {currentEntry.radical}
                                </span>
                              </span>
                            )}

                            {currentEntry.pos?.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center px-2 py-0.5 sm:py-1 rounded-xl bg-slate-100 text-slate-600 text-[11px] sm:text-xs font-bold"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        </div>
                      </div>

                      <div className="flex items-center justify-center text-xs font-bold text-slate-400 shrink-0 pt-1">
                        <span>{t(lang, 'study.tapToFlip')}</span>
                      </div>
                    </>
                  )}
                </Card25D>
              </div>
          </motion.div>

          {/* Fixed-height SRS Rating Slot (0px layout shift when flipping card!) */}
          <div className="h-[58px] sm:h-[64px] flex items-center justify-center w-full">
            {isFlipped ? (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={FLIP_SPRING}
                className="grid grid-cols-3 gap-2 sm:gap-4 w-full"
              >
                <Button25D
                  color="coral"
                  size="lg"
                  fullWidth
                  className="!px-2 sm:!px-6 !text-sm sm:!text-base"
                  onClick={() => handleRate('again')}
                >
                  <span className="truncate">{t(lang, 'study.again')}</span>
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                    1
                  </kbd>
                </Button25D>

                <Button25D
                  color="sky"
                  size="lg"
                  fullWidth
                  className="!px-2 sm:!px-6 !text-sm sm:!text-base"
                  onClick={() => handleRate('good')}
                >
                  <span className="truncate">{t(lang, 'study.good')}</span>
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                    2
                  </kbd>
                </Button25D>

                <Button25D
                  color="mint"
                  size="lg"
                  fullWidth
                  className="!px-2 sm:!px-6 !text-sm sm:!text-base"
                  onClick={() => handleRate('easy')}
                >
                  <span className="truncate">{t(lang, 'study.easy')}</span>
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                    3
                  </kbd>
                </Button25D>
              </motion.div>
            ) : (
              <button
                type="button"
                onClick={handleFlip}
                className="w-full h-[54px] rounded-2xl border-2 border-dashed border-slate-200/90 bg-white/60 hover:bg-white hover:border-[#FF7A59]/50 text-xs sm:text-sm font-bold text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                {t(lang, 'study.flipToRateHint')}
              </button>
            )}
          </div>

          {/* Subtle Desktop Shortcuts Hint */}
          <p className="hidden sm:block text-center text-xs font-semibold text-slate-400">
            {t(lang, 'study.shortcutsHint')}
          </p>
          </div>
        </div>
      ) : (
        /* CELEBRATORY EMPTY-DUE / DECK-COMPLETE STATE */
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={FLIP_SPRING}
        >
          <Card25D className="p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-4 min-h-[380px]">
            <div className="w-16 h-16 rounded-3xl bg-emerald-100 border-2 border-emerald-200 flex items-center justify-center text-emerald-600">
              {selection === 'due' ? (
                <CheckCircle2 className="w-9 h-9" />
              ) : (
                <Sparkles className="w-9 h-9" />
              )}
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-800">
              {t(lang, 'study.allCaughtUp')}
            </h2>

            <p className="text-slate-500 font-semibold max-w-md">
              {t(lang, 'study.allCaughtUpDesc')}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              {selection === 'due' ? (
                decks.length > 0 && (
                  <Button25D
                    color="coral"
                    size="lg"
                    onClick={() => handleSelectDeck(1)}
                  >
                    <span>{t(lang, 'study.studyUnit1')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button25D>
                )
              ) : (
                <>
                  <Button25D color="white" size="md" onClick={handleReplayDeck}>
                    <RotateCcw className="w-4 h-4" />
                    <span>{t(lang, 'quiz.playAgain')}</span>
                  </Button25D>

                  {activeDeckNumber !== null && activeDeckNumber < decks.length ? (
                    <Button25D
                      color="mint"
                      size="md"
                      onClick={() => handleSelectDeck(activeDeckNumber + 1)}
                    >
                      <span>{t(lang, 'study.lessonLabel', { index: activeDeckNumber + 1 })}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button25D>
                  ) : (
                    decks.length > 0 && (
                      <Button25D
                        color="coral"
                        size="md"
                        onClick={() => handleSelectDeck(1)}
                      >
                        <span>{t(lang, 'study.studyUnit1')}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Button25D>
                    )
                  )}
                </>
              )}
            </div>
          </Card25D>
        </motion.div>
      )}
      </div>

      {/* RIGHT COLUMN: Unified Lesson Word List & Mastery Tracker (order-3 & collapsible on mobile, right col on desktop) */}
      <aside className="order-3 xl:col-start-2 xl:row-start-1 flex flex-col gap-4">
        <Card25D className="p-3.5 sm:p-4">
          {/* Mobile Compact Accordion Toggle Header (always open on desktop xl+) */}
          <button
            type="button"
            aria-expanded={mobileWordListOpen}
            onClick={() => {
              soundEngine.playPop();
              setMobileWordListOpen((prev) => !prev);
            }}
            className="xl:hidden w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 border border-orange-200 text-[#EA580C]">
                <ListChecks className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold text-[#1E293B] truncate">
                  {selection === 'due'
                    ? lang === 'vi'
                      ? 'Danh sách ôn tập'
                      : 'Review Queue'
                    : t(lang, 'quiz.unitWordsTitle', { unit: activeDeckNumber ?? 1 })}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-extrabold tabular-nums">
                  <span className="text-emerald-600">{sideQueueStats.mastered} {t(lang, 'quiz.statusMastered').toLowerCase()}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-amber-600">{sideQueueStats.learning} {t(lang, 'quiz.statusNotMastered').toLowerCase()}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500">{sideQueueStats.unseen} {t(lang, 'quiz.statusUnseen').toLowerCase()}</span>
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
                : 'grid-rows-[0fr] opacity-0 xl:grid-rows-[1fr] xl:opacity-100',
            ].join(' ')}
          >
          <div className="overflow-hidden">
          <div
            className={
              mobileWordListOpen
                ? 'mt-3 pt-3 border-t border-slate-100 space-y-3 xl:mt-0 xl:pt-0 xl:border-t-0'
                : 'space-y-3'
            }
          >
          <div className="flex items-center justify-between gap-2">
            <h3 className="hidden xl:block font-display text-sm font-extrabold text-[#1E293B]">
              {selection === 'due'
                ? lang === 'vi'
                  ? 'Danh sách ôn tập'
                  : 'Review Queue'
                : t(lang, 'quiz.unitWordsTitle', { unit: activeDeckNumber ?? 1 })}
            </h3>
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setShowSideMeanings((prev) => !prev);
              }}
              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-extrabold text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
            >
              {showSideMeanings ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>
                {showSideMeanings ? t(lang, 'quiz.hideMeanings') : t(lang, 'quiz.showMeanings')}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 py-1.5 px-1">
              <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                {sideQueueStats.mastered}
              </div>
              <div className="text-[10px] font-bold text-emerald-600">
                {t(lang, 'quiz.statusMastered')}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 py-1.5 px-1">
              <div className="text-sm font-extrabold text-amber-700 tabular-nums">
                {sideQueueStats.learning}
              </div>
              <div className="text-[10px] font-bold text-amber-600">
                {t(lang, 'quiz.statusNotMastered')}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 py-1.5 px-1">
              <div className="text-sm font-extrabold text-slate-600 tabular-nums">
                {sideQueueStats.unseen}
              </div>
              <div className="text-[10px] font-bold text-slate-500">
                {t(lang, 'quiz.statusUnseen')}
              </div>
            </div>
          </div>

          {sideQueueEntries.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-5 text-center text-xs font-bold text-slate-400">
              ✓ 0
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 pr-1">
              {sideQueueEntries.map((item, idx) => {
                const isCurrent = currentEntry ? item.id === currentEntry.id : false;
                const card = progress.cards[item.id];
                const status = card?.status ?? 'new';
                const hasMistakes = (card?.wrongCount ?? 0) > 0 && status !== 'mastered';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (selection !== 'due') {
                        soundEngine.playPop();
                        setDeckIndex(idx);
                        setIsFlipped(false);
                        setMobileWordListOpen(false);
                      }
                    }}
                    className={[
                      'w-full flex items-center justify-between gap-2 py-2 px-2 rounded-xl text-left transition-colors',
                      selection !== 'due' ? 'cursor-pointer' : 'cursor-default',
                      isCurrent
                        ? 'bg-orange-50 border border-orange-200/80'
                        : 'hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-hanzi font-bold text-base text-[#1E293B]">
                          {item.hanzi}
                        </span>
                        {showSideMeanings && (
                          <span className="text-[11px] font-semibold text-slate-400 truncate">
                            {item.pinyin}
                          </span>
                        )}
                      </div>
                      {showSideMeanings && (
                        <div className="text-[11px] font-semibold text-slate-600 truncate">
                          {getDisplayMeaning(item, lang)}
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
                  </button>
                );
              })}
            </div>
          )}
          </div>
          </div>
          </div>
        </Card25D>
      </aside>

      {/* BOTTOM STAGE (order-2 right below flashcard on mobile, full-width row-2 on desktop!) */}
      <LessonBrowser
        className="order-2 xl:col-span-2 xl:row-start-2"
        lang={lang}
        groupLabel="Study queues"
        hskEntries={hskEntries ?? entries}
        progress={progress}
        activeUnitNumber={selection === 'due' ? null : activeDeckNumber}
        isCustomDeckActive={Boolean(activeCustomDeckId)}
        activeCustomDeckId={activeCustomDeckId}
        personalDecks={personalDecks}
        personalFolders={personalFolders}
        onSelectHskUnit={handleSelectDeck}
        onStudyPersonalDeck={onStudyPersonalDeck}
        onOpenCustomDecks={onOpenCustomDecks}
        rightAction={
          <button
            type="button"
            aria-pressed={selection === 'due'}
            onClick={handleSelectDue}
            className={[
              'inline-flex items-center gap-2 px-4 py-1.5 rounded-full border-2 border-b-[4px] font-display font-bold text-xs sm:text-sm transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
              selection === 'due'
                ? 'bg-[#FF7A59] border-[#EA580C] text-white bevel-25d'
                : 'bg-white border-slate-200 border-b-slate-300 text-slate-700 hover:bg-slate-50',
            ].join(' ')}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'study.dueToday')}</span>
            <span
              className={[
                'inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-extrabold',
                selection === 'due'
                  ? 'bg-white/25 text-white'
                  : dueIds.length > 0
                    ? 'bg-[#FF7A59]/15 text-[#EA580C]'
                    : 'bg-slate-100 text-slate-500',
              ].join(' ')}
            >
              {dueIds.length}
            </span>
          </button>
        }
      />
    </section>
  );
}
