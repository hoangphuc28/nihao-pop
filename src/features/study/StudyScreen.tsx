import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Folder,
  Gauge,
  Layers,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { VocabEntry } from '../../data/types';
import { formatHskLabel, getDisplayMeaning } from '../../data/vocabLoader';
import { getDueVocabIds, splitIntoDecks, type SrsRating } from '../../engine/srs';
import type { ProgressState } from '../../storage/progressStore';
import { getDeckFolders, type TeacherDeck } from '../../storage/teacherStore';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface StudyScreenProps {
  entries: VocabEntry[];
  progress: ProgressState;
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
  progress,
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
  const [deckBrowserTab, setDeckBrowserTab] = useState<'hsk' | 'personal'>('hsk');
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('__all__');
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

  const [selection, setSelection] = useState<QueueSelection>(() =>
    dueIds.length > 0 ? 'due' : 'deck:1',
  );
  const [deckIndex, setDeckIndex] = useState(0);
  const [ratedDueIds, setRatedDueIds] = useState<Set<string>>(() => new Set());
  const [isFlipped, setIsFlipped] = useState(false);

  // Reset session cleanly when switching HSK level (entries list changes)
  useEffect(() => {
    if (prevSignatureRef.current !== entriesSignature) {
      prevSignatureRef.current = entriesSignature;
      setSelection(dueIds.length > 0 ? 'due' : 'deck:1');
      setDeckIndex(0);
      setRatedDueIds(new Set());
      setIsFlipped(false);
    }
  }, [entriesSignature, dueIds.length]);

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

  const handleSelectDeck = useCallback((index: number) => {
    soundEngine.playPop();
    setSelection(`deck:${index}`);
    setDeckIndex(0);
    setIsFlipped(false);
  }, []);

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

  const personalFolderNames = useMemo(() => {
    const set = new Set<string>(personalFolders);
    for (const d of personalDecks) {
      for (const f of getDeckFolders(d)) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [personalFolders, personalDecks]);

  const filteredPersonalDecks = useMemo(() => {
    if (selectedFolderFilter === '__all__') return personalDecks;
    if (selectedFolderFilter === '__none__') {
      return personalDecks.filter((d) => getDeckFolders(d).length === 0);
    }
    return personalDecks.filter((d) => getDeckFolders(d).includes(selectedFolderFilter));
  }, [personalDecks, selectedFolderFilter]);

  return (
    <section className="w-full flex flex-col gap-6">
      {/* TOP STAGE: Full-width Centered Flashcard + Right Word List on wide desktop */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Main Centered Flashcard Column */}
        <div className="flex flex-col gap-4 min-w-0">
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
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-5">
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
                    <Card25D className="p-6 sm:p-10 min-h-[360px] sm:min-h-[430px] flex flex-col justify-between transition-colors hover:border-slate-300">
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

                      <div className="flex flex-col items-center justify-center text-center my-6">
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
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                        <div className="flex flex-wrap items-baseline gap-3">
                          <span className="font-hanzi font-bold text-3xl sm:text-4xl text-slate-900">
                            {currentEntry.hanzi}
                          </span>
                          <TonePinyin
                            pinyin={currentEntry.pinyin}
                            tones={currentEntry.tones}
                            colored={toneColors}
                            className="text-xl sm:text-2xl"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={t(lang, 'study.listenNormal')}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('normal');
                            }}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-[#0284C7] transition-colors cursor-pointer"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={t(lang, 'study.listenSlow')}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakCurrent('slow');
                            }}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-[#D97706] transition-colors cursor-pointer"
                          >
                            <Gauge className="w-4 h-4" />
                          </button>

                          <Button25D
                            color="white"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToWriting(currentEntry);
                            }}
                          >
                            <PenTool className="w-3.5 h-3.5 text-[#8B5CF6]" />
                            <span>{t(lang, 'study.practiceWriting')}</span>
                          </Button25D>
                        </div>
                      </div>

                      <div className="flex flex-col items-center text-center my-6 gap-3">
                        {currentEntry.hanViet && (
                          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-violet-50 border border-violet-200/80 text-violet-700 text-xs font-extrabold tracking-wider">
                            <span className="opacity-70 uppercase">{t(lang, 'study.hanViet')}:</span>
                            <span>{currentEntry.hanViet}</span>
                          </div>
                        )}

                        <p className="text-2xl sm:text-3xl font-extrabold text-slate-800 leading-snug max-w-2xl">
                          {displayMeaning}
                        </p>

                        {showEnglishSecondary && (
                          <p className="text-sm sm:text-base font-semibold text-slate-500 max-w-xl">
                            {englishGloss}
                          </p>
                        )}

                        {(currentEntry.radical || (currentEntry.pos && currentEntry.pos.length > 0)) && (
                          <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                            {currentEntry.radical && (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-bold">
                                <span>{t(lang, 'study.radical')}:</span>
                                <span className="font-hanzi text-sm font-bold">
                                  {currentEntry.radical}
                                </span>
                              </span>
                            )}

                            {currentEntry.pos?.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-center text-xs font-bold text-slate-400">
                        <span>{t(lang, 'study.tapToFlip')}</span>
                      </div>
                    </>
                  )}
                </Card25D>
              </div>
          </motion.div>

          {/* 3 Tactile SRS Rating Buttons (shown after flipping) */}
          {isFlipped && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={FLIP_SPRING}
              className="grid grid-cols-3 gap-3 sm:gap-4"
            >
              <Button25D
                color="coral"
                size="lg"
                fullWidth
                onClick={() => handleRate('again')}
              >
                <span>{t(lang, 'study.again')}</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                  1
                </kbd>
              </Button25D>

              <Button25D
                color="sky"
                size="lg"
                fullWidth
                onClick={() => handleRate('good')}
              >
                <span>{t(lang, 'study.good')}</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                  2
                </kbd>
              </Button25D>

              <Button25D
                color="mint"
                size="lg"
                fullWidth
                onClick={() => handleRate('easy')}
              >
                <span>{t(lang, 'study.easy')}</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-black/15 text-xs font-mono">
                  3
                </kbd>
              </Button25D>
            </motion.div>
          )}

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
                      <span>Unit {activeDeckNumber + 1}</span>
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

      {/* RIGHT COLUMN: Active Queue Word List (no duplicate Due title) */}
      <aside className="hidden xl:flex flex-col gap-4">
        <Card25D className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-extrabold text-[#1E293B]">
              {selection === 'due'
                ? lang === 'vi'
                  ? 'Danh sách ôn tập'
                  : 'Review Queue'
                : `Unit ${activeDeckNumber ?? 1}`}
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-600">
              {sideQueueEntries.length}
            </span>
          </div>

          {sideQueueEntries.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-5 text-center text-xs font-bold text-slate-400">
              ✓ 0
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 pr-1">
              {sideQueueEntries.map((item, idx) => {
                const isCurrent = currentEntry ? item.id === currentEntry.id : false;
                const status = progress.cards[item.id]?.status ?? 'new';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (selection !== 'due') {
                        soundEngine.playPop();
                        setDeckIndex(idx);
                        setIsFlipped(false);
                      }
                    }}
                    className={[
                      'w-full flex items-center justify-between gap-2.5 py-2.5 px-2.5 rounded-xl text-left transition-colors',
                      selection !== 'due' ? 'cursor-pointer' : 'cursor-default',
                      isCurrent
                        ? 'bg-orange-50 border border-orange-200/80'
                        : 'hover:bg-slate-50',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={[
                          'h-2.5 w-2.5 rounded-full shrink-0',
                          status === 'mastered'
                            ? 'bg-[#10B981]'
                            : status === 'learning'
                              ? 'bg-[#FBBF24]'
                              : 'bg-slate-300',
                        ].join(' ')}
                      />
                      <span className="font-hanzi font-bold text-lg text-[#1E293B] shrink-0">
                        {item.hanzi}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 truncate">
                        {item.pinyin}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-400 truncate max-w-[100px]">
                      {getDisplayMeaning(item, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card25D>
      </aside>
      </div>

      {/* BOTTOM STAGE: Responsive Unit Grid (scales 2 -> 3 -> max 4 units per row) */}
      <Card25D className="p-4 sm:p-5 space-y-4">
        <div
          className="flex flex-col gap-3"
          role="group"
          aria-label="Study queues"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setDeckBrowserTab('hsk');
                }}
                className={[
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border-2 font-display font-extrabold text-sm sm:text-base transition-all cursor-pointer',
                  deckBrowserTab === 'hsk'
                    ? 'bg-sky-50 border-sky-300 text-[#0284C7]'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                ].join(' ')}
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>{t(lang, 'study.unitDeck')}</span>
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-extrabold text-slate-500">
                  {decks.length}
                </span>
              </button>

              {personalDecks.length > 0 && onStudyPersonalDeck && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setDeckBrowserTab('personal');
                  }}
                  className={[
                    'inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border-2 font-display font-extrabold text-sm sm:text-base transition-all cursor-pointer',
                    deckBrowserTab === 'personal'
                      ? 'bg-violet-50 border-violet-300 text-violet-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                  ].join(' ')}
                >
                  <Folder className="w-4 h-4" aria-hidden="true" />
                  <span>{t(lang, 'teacher.personalDecks')}</span>
                  <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-extrabold text-slate-500">
                    {personalDecks.length}
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenCustomDecks && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    onOpenCustomDecks();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border-2 border-violet-200 border-b-[4px] border-b-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-700 font-display font-bold text-sm transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'study.createCustomDeck')}</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={selection === 'due'}
                onClick={handleSelectDue}
                className={[
                  'inline-flex items-center gap-2 px-4 py-2 rounded-2xl border-2 border-b-[4px] font-display font-bold text-sm transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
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
            </div>
          </div>

          {deckBrowserTab === 'personal' && personalDecks.length > 0 && onStudyPersonalDeck ? (
            <div className="space-y-3">
              {/* Personal Folder Filter Pills */}
              {personalFolderNames.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setSelectedFolderFilter('__all__');
                    }}
                    className={[
                      'rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                      selectedFolderFilter === '__all__'
                        ? 'bg-[#1E293B] border-[#0F172A] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300',
                    ].join(' ')}
                  >
                    {t(lang, 'teacher.allFolders')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setSelectedFolderFilter('__none__');
                    }}
                    className={[
                      'rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                      selectedFolderFilter === '__none__'
                        ? 'bg-[#1E293B] border-[#0F172A] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300',
                    ].join(' ')}
                  >
                    {t(lang, 'teacher.noFolder')}
                  </button>
                  {personalFolderNames.map((fname) => (
                    <button
                      key={fname}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setSelectedFolderFilter(fname);
                      }}
                      className={[
                        'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                        selectedFolderFilter === fname
                          ? 'bg-[#8B5CF6] border-[#6D28D9] text-white'
                          : 'bg-violet-50/70 border-violet-200 text-violet-700 hover:bg-violet-100',
                      ].join(' ')}
                    >
                      <Folder className="h-3 w-3" />
                      <span>{fname}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {filteredPersonalDecks.map((deck) => {
                  const isCurrentDeck = activeCustomDeckId === deck.id;
                  return (
                    <button
                      key={deck.id}
                      type="button"
                      disabled={deck.items.length === 0}
                      onClick={() => {
                        soundEngine.playPop();
                        onStudyPersonalDeck(deck);
                      }}
                      className={[
                        'flex flex-col justify-between gap-2 p-3.5 rounded-2xl border-2 border-b-[4px] text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-[2px] active:border-b-2',
                        isCurrentDeck
                          ? 'bg-[#8B5CF6] border-[#6D28D9] text-white bevel-25d'
                          : 'bg-slate-50/70 border-slate-200 border-b-slate-300 text-[#1E293B] hover:bg-white hover:border-violet-300',
                      ].join(' ')}
                    >
                      <div className="space-y-1">
                        {getDeckFolders(deck).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {getDeckFolders(deck).map((fname) => (
                              <span
                                key={fname}
                                className={[
                                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold',
                                  isCurrentDeck
                                    ? 'bg-white/20 text-white'
                                    : 'bg-violet-100 text-violet-700',
                                ].join(' ')}
                              >
                                <Folder className="h-2.5 w-2.5" />
                                <span>{fname}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="font-display font-extrabold text-sm sm:text-base leading-tight truncate">
                          {deck.title || 'Untitled Deck'}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs font-extrabold opacity-80">
                        <span>{t(lang, 'teacher.wordCount', { count: deck.items.length })}</span>
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {decks.map((deck) => {
                const masteredCount = deck.entries.filter(
                  (entry) => progress.cards[entry.id]?.status === 'mastered',
                ).length;
                const isActive = selection === `deck:${deck.index}`;
                const isFullyMastered =
                  deck.entries.length > 0 && masteredCount === deck.entries.length;
                const pct =
                  deck.entries.length > 0
                    ? Math.round((masteredCount / deck.entries.length) * 100)
                    : 0;

                return (
                  <button
                    key={deck.index}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectDeck(deck.index)}
                    className={[
                      'flex flex-col gap-2 p-3 sm:p-3.5 rounded-2xl border-2 border-b-[4px] font-display font-bold text-left transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
                      isActive
                        ? 'bg-[#0284C7] border-[#0369A1] text-white bevel-25d'
                        : 'bg-slate-50/70 border-slate-200 border-b-slate-300 text-slate-700 hover:bg-white hover:border-slate-300',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-sm sm:text-base font-extrabold">
                        Unit {deck.index}
                      </span>
                      <span
                        className={[
                          'text-xs font-extrabold px-2 py-0.5 rounded-lg tabular-nums',
                          isActive
                            ? 'bg-white/20 text-white'
                            : isFullyMastered
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-white border border-slate-200 text-slate-500',
                        ].join(' ')}
                      >
                        {masteredCount}/{deck.entries.length}
                      </span>
                    </div>
                    <div
                      className={[
                        'h-1.5 w-full rounded-full overflow-hidden',
                        isActive ? 'bg-white/25' : 'bg-slate-200/80',
                      ].join(' ')}
                    >
                      <div
                        className={[
                          'h-full rounded-full transition-all',
                          isActive ? 'bg-white' : 'bg-[#10B981]',
                        ].join(' ')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Card25D>
    </section>
  );
}
