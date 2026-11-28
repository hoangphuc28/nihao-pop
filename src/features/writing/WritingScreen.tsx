import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  ListChecks,
  PenTool,
  Play,
  RefreshCw,
  Search,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type { VocabEntry } from '../../data/types';
import { getDisplayMeaning } from '../../data/vocabLoader';
import type { ProgressState } from '../../storage/progressStore';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface WritingScreenProps {
  entries: VocabEntry[];
  initialEntry?: VocabEntry | null;
  progress: ProgressState;
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onTtsUnavailable?: () => void;
}

type WritingStatus = 'unseen' | 'practicing' | 'done';
type StatusFilter = 'all' | WritingStatus;

interface WritingProgressStore {
  statusById: Record<string, 'practicing' | 'done'>;
  completedCharsById: Record<string, string[]>;
}

const WRITING_STORAGE_KEY = 'nihaopop_writing_progress_v1';
const CANVAS_SIZE = 290;
const CANVAS_PADDING = 16;
const PAGE_SIZE = 60;

function loadWritingProgress(): WritingProgressStore {
  try {
    const raw = localStorage.getItem(WRITING_STORAGE_KEY);
    if (!raw) return { statusById: {}, completedCharsById: {} };
    const parsed = JSON.parse(raw) as Partial<WritingProgressStore>;
    return {
      statusById:
        parsed.statusById && typeof parsed.statusById === 'object' ? parsed.statusById : {},
      completedCharsById:
        parsed.completedCharsById && typeof parsed.completedCharsById === 'object'
          ? parsed.completedCharsById
          : {},
    };
  } catch {
    return { statusById: {}, completedCharsById: {} };
  }
}

function saveWritingProgress(store: WritingProgressStore): void {
  try {
    localStorage.setItem(WRITING_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Safe no-op in restricted storage environments
  }
}

function extractCharacters(hanzi: string): string[] {
  const chars = Array.from(hanzi.trim());
  const cjk = chars.filter((ch) => /[\u4e00-\u9fff]/.test(ch));
  return cjk.length > 0 ? cjk : chars;
}

export function WritingScreen({
  entries,
  initialEntry = null,
  progress,
  onRecordPractice,
  onTtsUnavailable,
}: WritingScreenProps): React.JSX.Element {
  const { lang, toneColors } = progress.preferences;

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [writingStore, setWritingStore] = useState<WritingProgressStore>(() =>
    loadWritingProgress(),
  );
  const [selectedWord, setSelectedWord] = useState<VocabEntry | null>(
    () => initialEntry ?? entries[0] ?? null,
  );
  const [activeCharIndex, setActiveCharIndex] = useState(0);
  const [showOutline, setShowOutline] = useState(true);
  const [isQuizActive, setIsQuizActive] = useState(false);
  const [strokesDone, setStrokesDone] = useState(0);
  const [totalStrokes, setTotalStrokes] = useState<number | null>(null);
  const [charComplete, setCharComplete] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const writerContainerRef = useRef<HTMLDivElement | null>(null);
  const writerRef = useRef<HanziWriter | null>(null);
  const showOutlineRef = useRef(showOutline);
  showOutlineRef.current = showOutline;
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);

  const selectedWordRef = useRef<VocabEntry | null>(selectedWord);
  selectedWordRef.current = selectedWord;

  const getWordStatus = useCallback(
    (id: string): WritingStatus => writingStore.statusById[id] ?? 'unseen',
    [writingStore.statusById],
  );

  const updateWritingStore = useCallback(
    (updater: (prev: WritingProgressStore) => WritingProgressStore) => {
      setWritingStore((prev) => {
        const next = updater(prev);
        saveWritingProgress(next);
        return next;
      });
    },
    [],
  );

  // Reset picker pagination when level entries, search query, or filter changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [entries, searchQuery, statusFilter]);

  // Sync when initialEntry prop changes (e.g. jumping from Flashcards or Dictionary)
  useEffect(() => {
    if (initialEntry) {
      setSelectedWord(initialEntry);
      setActiveCharIndex(0);
    }
  }, [initialEntry]);

  // If HSK level changes and current selected word is no longer in entries (and no initialEntry matches), pick first
  useEffect(() => {
    if (entries.length === 0) {
      if (!initialEntry) {
        setSelectedWord(null);
        setActiveCharIndex(0);
      }
      return;
    }
    const current = selectedWordRef.current;
    if (current && (entries.some((e) => e.id === current.id) || initialEntry?.id === current.id)) {
      return;
    }
    setSelectedWord(initialEntry ?? entries[0]);
    setActiveCharIndex(0);
  }, [entries, initialEntry]);

  const statusCounts = useMemo(() => {
    let practicing = 0;
    let done = 0;
    for (const entry of entries) {
      const st = getWordStatus(entry.id);
      if (st === 'done') done += 1;
      else if (st === 'practicing') practicing += 1;
    }
    const unseen = Math.max(0, entries.length - done - practicing);
    return { all: entries.length, unseen, practicing, done };
  }, [entries, getWordStatus]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter !== 'all' && getWordStatus(entry.id) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      if (entry.hanzi.includes(q)) return true;
      if (entry.pinyin.toLowerCase().includes(q)) return true;
      if (entry.pinyinPlain.toLowerCase().includes(q)) return true;
      if (entry.meaningVi?.toLowerCase().includes(q)) return true;
      if (entry.meaningEn.some((m) => m.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [entries, searchQuery, statusFilter, getWordStatus]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount],
  );
  const remainingCount = Math.max(0, filteredEntries.length - visibleEntries.length);

  const chars = useMemo(
    () => (selectedWord ? extractCharacters(selectedWord.hanzi) : []),
    [selectedWord],
  );
  const safeCharIndex = activeCharIndex < chars.length ? activeCharIndex : 0;
  const activeChar = chars[safeCharIndex] ?? '';

  const cleanupWriter = useCallback(() => {
    const currentWriter = writerRef.current;
    if (currentWriter) {
      try {
        currentWriter.cancelQuiz();
      } catch {
        // Safe cleanup
      }
      try {
        void currentWriter.pauseAnimation();
      } catch {
        // Safe cleanup
      }
      writerRef.current = null;
    }
    if (writerContainerRef.current) {
      writerContainerRef.current.innerHTML = '';
    }
  }, []);

  // Initialize / recreate HanziWriter cleanly on character change or retry
  useEffect(() => {
    const containerEl = writerContainerRef.current;
    if (!containerEl || !activeChar) {
      cleanupWriter();
      return;
    }

    let cancelled = false;

    cleanupWriter();
    setLoadError(false);
    setCharComplete(false);
    setIsQuizActive(false);
    setStrokesDone(0);
    setTotalStrokes(null);

    try {
      const writer = HanziWriter.create(containerEl, activeChar, {
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
        padding: CANVAS_PADDING,
        showOutline: showOutlineRef.current,
        strokeColor: '#1E293B',
        radicalColor: '#FF7A59',
        highlightColor: '#10B981',
        drawingColor: '#FF5A5F',
        onLoadCharDataSuccess: (data) => {
          if (cancelled) return;
          setTotalStrokes(data.strokes.length);
        },
        onLoadCharDataError: () => {
          if (cancelled) return;
          setLoadError(true);
        },
      });
      writerRef.current = writer;
    } catch {
      if (!cancelled) {
        setLoadError(true);
      }
    }

    return () => {
      cancelled = true;
      cleanupWriter();
    };
  }, [activeChar, retryNonce, cleanupWriter]);

  const handleSelectWord = (entry: VocabEntry) => {
    setSelectedWord(entry);
    setActiveCharIndex(0);
    setMobilePickerOpen(false);
  };

  const markWordPracticingIfUnseen = useCallback(
    (wordId: string) => {
      updateWritingStore((prev) => {
        if (prev.statusById[wordId]) return prev;
        return {
          ...prev,
          statusById: { ...prev.statusById, [wordId]: 'practicing' },
        };
      });
    },
    [updateWritingStore],
  );

  const handleToggleMarkDone = () => {
    if (!selectedWord) return;
    soundEngine.playPop();
    const id = selectedWord.id;
    const current = getWordStatus(id);
    updateWritingStore((prev) => {
      const nextStatus = { ...prev.statusById };
      if (current === 'done') {
        nextStatus[id] = 'practicing';
      } else {
        nextStatus[id] = 'done';
      }
      return {
        ...prev,
        statusById: nextStatus,
      };
    });
  };

  const handleAnimate = () => {
    const writer = writerRef.current;
    if (!writer || loadError) return;
    if (selectedWord) {
      markWordPracticingIfUnseen(selectedWord.id);
    }
    try {
      writer.cancelQuiz();
    } catch {
      // Safe no-op
    }
    setIsQuizActive(false);
    void writer.animateCharacter();
  };

  const handleStartQuiz = () => {
    const writer = writerRef.current;
    if (!writer || !selectedWord || loadError) return;

    setCharComplete(false);
    setStrokesDone(0);
    setIsQuizActive(true);

    const targetWordId = selectedWord.id;
    const targetChar = activeChar;
    const allWordChars = chars;
    markWordPracticingIfUnseen(targetWordId);

    void writer.quiz({
      onCorrectStroke: (strokeData) => {
        const done = strokeData.strokeNum + 1;
        setStrokesDone(done);
        setTotalStrokes(done + strokeData.strokesRemaining);
        soundEngine.playPop();
      },
      onMistake: () => {
        soundEngine.playWrong();
      },
      onComplete: () => {
        setIsQuizActive(false);
        setCharComplete(true);
        soundEngine.playCorrect();
        onRecordPractice(targetWordId, true, 12);

        updateWritingStore((prev) => {
          const prevChars = prev.completedCharsById[targetWordId] ?? [];
          const nextChars = prevChars.includes(targetChar)
            ? prevChars
            : [...prevChars, targetChar];
          const allDone = allWordChars.every((c) => nextChars.includes(c));
          return {
            statusById: {
              ...prev.statusById,
              [targetWordId]: allDone ? 'done' : prev.statusById[targetWordId] ?? 'practicing',
            },
            completedCharsById: {
              ...prev.completedCharsById,
              [targetWordId]: nextChars,
            },
          };
        });
      },
    });
  };

  const handleToggleOutline = () => {
    const next = !showOutline;
    setShowOutline(next);
    const writer = writerRef.current;
    if (!writer || loadError) return;
    if (next) {
      void writer.showOutline();
    } else {
      void writer.hideOutline();
    }
  };

  const handleSpeak = () => {
    if (!selectedWord) return;
    const ok = ttsEngine.speakChinese(selectedWord.hanzi, 'normal');
    if (!ok) {
      onTtsUnavailable?.();
    }
  };

  const handleRetryLoad = () => {
    setLoadError(false);
    setRetryNonce((prev) => prev + 1);
  };

  const selectedStatus = selectedWord ? getWordStatus(selectedWord.id) : 'unseen';
  const selectedCompletedChars = selectedWord
    ? writingStore.completedCharsById[selectedWord.id] ?? []
    : [];

  return (
    <div className="w-full max-w-6xl mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 sm:gap-6 items-start">
      {/* Center Main Stage: Centered Tian Zi Ge (田字格) Practice Canvas */}
      <div className="w-full min-w-0">
        <Card25D className="w-full p-4 sm:p-7 flex flex-col items-center gap-4 sm:gap-6">
          {!selectedWord ? (
            <p className="text-slate-500 font-semibold py-16">
              {t(lang, 'writing.selectWord')}
            </p>
          ) : (
            <>
              {/* Word Metadata Header + Manual Written Status Toggle */}
              <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="text-center sm:text-left">
                  <div className="flex items-baseline justify-center sm:justify-start gap-3">
                    <span className="font-hanzi text-3xl font-bold text-slate-900">
                      {selectedWord.hanzi}
                    </span>
                    <TonePinyin
                      pinyin={selectedWord.pinyin}
                      tones={selectedWord.tones}
                      colored={toneColors}
                      className="text-lg"
                    />
                  </div>
                  <p className="text-slate-600 font-semibold text-sm mt-0.5">
                    {getDisplayMeaning(selectedWord, lang)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                  {/* Multi-character selector pills */}
                  {chars.length > 0 && (
                    <div
                      role="group"
                      aria-label="Character selector"
                      className="flex items-center gap-1.5"
                    >
                      {chars.map((char, idx) => {
                        const isCharDone = selectedCompletedChars.includes(char);
                        return (
                          <Button25D
                            key={`${char}-${idx}`}
                            size="sm"
                            color={idx === safeCharIndex ? 'coral' : 'white'}
                            aria-pressed={idx === safeCharIndex}
                            aria-label={char}
                            onClick={() => setActiveCharIndex(idx)}
                            className="relative font-hanzi text-lg min-w-[44px] px-3"
                          >
                            <span>{char}</span>
                            {isCharDone && (
                              <span
                                aria-hidden="true"
                                className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-[#10B981] text-white flex items-center justify-center shadow-xs"
                              >
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </Button25D>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Mark as Written Toggle */}
                  <button
                    type="button"
                    onClick={handleToggleMarkDone}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer',
                      selectedStatus === 'done'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-300 hover:text-emerald-700',
                    ].join(' ')}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {selectedStatus === 'done'
                        ? t(lang, 'writing.markedDone')
                        : t(lang, 'writing.markDone')}
                    </span>
                  </button>
                </div>
              </div>

              {/* Tian Zi Ge (田字格) Canvas Container */}
              <div className="relative flex flex-col items-center gap-3">
                <div
                  className="relative rounded-3xl bg-[#FFFDF9] border-2 border-slate-300 border-b-[6px] border-b-slate-300 shadow-inner overflow-hidden"
                  style={{ width: CANVAS_SIZE, height: CANVAS_SIZE }}
                >
                  {/* Tian Zi Ge guide lines */}
                  <svg
                    viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <line
                      x1={CANVAS_SIZE / 2}
                      y1={0}
                      x2={CANVAS_SIZE / 2}
                      y2={CANVAS_SIZE}
                      stroke="#E2E8F0"
                      strokeWidth="1.5"
                      strokeDasharray="6 6"
                    />
                    <line
                      x1={0}
                      y1={CANVAS_SIZE / 2}
                      x2={CANVAS_SIZE}
                      y2={CANVAS_SIZE / 2}
                      stroke="#E2E8F0"
                      strokeWidth="1.5"
                      strokeDasharray="6 6"
                    />
                    <line
                      x1={0}
                      y1={0}
                      x2={CANVAS_SIZE}
                      y2={CANVAS_SIZE}
                      stroke="#F1F5F9"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    <line
                      x1={CANVAS_SIZE}
                      y1={0}
                      x2={0}
                      y2={CANVAS_SIZE}
                      stroke="#F1F5F9"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                  </svg>

                  {/* HanziWriter SVG mount target */}
                  <div
                    ref={writerContainerRef}
                    data-testid="hanzi-writer-canvas"
                    className="relative z-10 w-full h-full touch-none"
                  />

                  {/* Offline / Load Error Fallback */}
                  {loadError && (
                    <div
                      role="alert"
                      className="absolute inset-0 z-20 bg-white/95 backdrop-blur-sm p-5 flex flex-col items-center justify-center text-center gap-3"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-rose-50 border-2 border-rose-200 flex items-center justify-center text-rose-500">
                        <WifiOff className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700 leading-snug">
                        {t(lang, 'writing.offlineFallback')}
                      </p>
                      <Button25D color="coral" size="sm" onClick={handleRetryLoad}>
                        <RefreshCw className="w-4 h-4" />
                        {t(lang, 'writing.retryLoad')}
                      </Button25D>
                    </div>
                  )}
                </div>

                {/* Stroke Progress / Completion Banner */}
                {totalStrokes !== null && !loadError && (
                  <div className="text-xs font-bold text-slate-500">
                    {t(lang, 'writing.strokesDone', {
                      done: strokesDone,
                      total: totalStrokes,
                    })}
                  </div>
                )}

                {charComplete && (
                  <div
                    role="status"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-50 border-2 border-emerald-300 text-emerald-700 font-display font-extrabold text-sm"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    {t(lang, 'writing.charComplete')} (+12 XP)
                  </div>
                )}
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                <Button25D
                  color="sky"
                  size="md"
                  disabled={loadError}
                  onClick={handleAnimate}
                >
                  <Play className="w-4 h-4" />
                  {t(lang, 'writing.animate')}
                </Button25D>

                <Button25D
                  color={isQuizActive ? 'mint' : 'coral'}
                  size="md"
                  disabled={loadError}
                  onClick={handleStartQuiz}
                >
                  <PenTool className="w-4 h-4" />
                  {t(lang, 'writing.quiz')}
                </Button25D>

                <Button25D
                  color="white"
                  size="md"
                  disabled={loadError}
                  onClick={handleToggleOutline}
                >
                  {showOutline ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      {t(lang, 'writing.hideOutline')}
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      {t(lang, 'writing.showOutline')}
                    </>
                  )}
                </Button25D>

                <Button25D color="sunny" size="md" onClick={handleSpeak}>
                  <Volume2 className="w-4 h-4" />
                  {t(lang, 'study.listenNormal')}
                </Button25D>
              </div>
            </>
          )}
        </Card25D>
      </div>

      {/* Right Column: Searchable Word Picker + Writing Status Tracker (collapsible on mobile < xl) */}
      <Card25D className="p-3.5 sm:p-4 flex flex-col">
        <button
          type="button"
          aria-expanded={mobilePickerOpen}
          onClick={() => {
            soundEngine.playPop();
            setMobilePickerOpen((prev) => !prev);
          }}
          className="xl:hidden w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 border border-sky-200 text-[#0284C7]">
              <ListChecks className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-extrabold text-[#1E293B] truncate">
                {lang === 'vi' ? 'Chọn chữ luyện viết' : 'Pick Word to Practice'}
              </div>
              <div className="text-[11px] font-bold text-slate-500">
                {t(lang, 'writing.progressSummary', {
                  done: statusCounts.done,
                  total: statusCounts.all,
                })}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-600 shrink-0">
            <span>{mobilePickerOpen ? (lang === 'vi' ? 'Thu gọn' : 'Hide') : (lang === 'vi' ? 'Đổi chữ' : 'Switch')}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${mobilePickerOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>

        <div
          className={[
            'grid transition-[grid-template-rows,opacity] duration-250 ease-out',
            mobilePickerOpen
              ? 'grid-rows-[1fr] opacity-100'
              : 'grid-rows-[0fr] opacity-0 xl:grid-rows-[1fr] xl:opacity-100',
          ].join(' ')}
        >
        <div className="overflow-hidden">
        <div
          className={
            mobilePickerOpen
              ? 'mt-3 pt-3 border-t border-slate-100 flex flex-col gap-3 xl:mt-0 xl:pt-0 xl:border-t-0'
              : 'flex flex-col gap-3'
          }
        >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-extrabold text-slate-600">
            {t(lang, 'writing.progressSummary', {
              done: statusCounts.done,
              total: statusCounts.all,
            })}
          </span>
          {statusCounts.practicing > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
              <Clock className="w-3 h-3" />
              <span>
                {statusCounts.practicing} {t(lang, 'writing.statusPracticing').toLowerCase()}
              </span>
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(lang, 'writing.searchWords')}
            aria-label={t(lang, 'writing.searchWords')}
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 border-2 border-slate-200 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#FF7A59] transition-colors"
          />
        </div>

        {/* Status Filter Pills */}
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { key: 'all', label: t(lang, 'writing.statusAll'), count: statusCounts.all },
              { key: 'unseen', label: t(lang, 'writing.statusUnseen'), count: statusCounts.unseen },
              {
                key: 'practicing',
                label: t(lang, 'writing.statusPracticing'),
                count: statusCounts.practicing,
              },
              { key: 'done', label: t(lang, 'writing.statusDone'), count: statusCounts.done },
            ] as const
          ).map(({ key, label, count }) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setStatusFilter(key);
                }}
                className={[
                  'rounded-xl border px-1.5 py-1.5 text-[11px] font-extrabold transition-colors cursor-pointer text-center leading-tight',
                  active
                    ? 'bg-[#1E293B] border-[#0F172A] text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300',
                ].join(' ')}
              >
                <div className="truncate">{label}</div>
                <div className={active ? 'text-[10px] opacity-80' : 'text-[10px] text-slate-400'}>
                  {count}
                </div>
              </button>
            );
          })}
        </div>

        <div className="max-h-[480px] overflow-y-auto pr-1 space-y-1.5">
          {visibleEntries.map((entry) => {
            const isSelected = selectedWord?.id === entry.id;
            const status = getWordStatus(entry.id);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => handleSelectWord(entry)}
                aria-pressed={isSelected}
                className={[
                  'w-full text-left px-3 py-2.5 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between gap-2',
                  isSelected
                    ? 'bg-[#FFF5F2] border-[#FF7A59] shadow-sm'
                    : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200',
                ].join(' ')}
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-hanzi text-xl font-bold text-slate-900">
                      {entry.hanzi}
                    </span>
                    <span className="text-xs font-bold text-slate-500 truncate">
                      {entry.pinyin}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {getDisplayMeaning(entry, lang)}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  {status === 'done' ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{t(lang, 'writing.statusDone')}</span>
                    </span>
                  ) : status === 'practicing' ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                      <PenTool className="w-2.5 h-2.5" />
                      <span>{t(lang, 'writing.statusPracticing')}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                      HSK {entry.hsk === 7 ? '7–9' : entry.hsk}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          {remainingCount > 0 && (
            <div className="pt-2 pb-1 flex justify-center">
              <Button25D
                color="white"
                size="sm"
                fullWidth
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              >
                {t(lang, 'dictionary.loadMore')} ({remainingCount})
              </Button25D>
            </div>
          )}
          {filteredEntries.length === 0 && (
            <p className="text-center text-sm text-slate-500 py-6">
              {t(lang, 'dictionary.noResults')}
            </p>
          )}
        </div>
        </div>
        </div>
        </div>
      </Card25D>
    </div>
  );
}
