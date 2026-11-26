import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import {
  CheckCircle2,
  Eye,
  EyeOff,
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

const CANVAS_SIZE = 280;
const CANVAS_PADDING = 16;
const PAGE_SIZE = 60;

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
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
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
  const selectedWordRef = useRef<VocabEntry | null>(selectedWord);
  selectedWordRef.current = selectedWord;

  // Reset picker pagination when level entries or search query changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [entries, searchQuery]);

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

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return entries;
    }
    return entries.filter((entry) => {
      if (entry.hanzi.includes(q)) return true;
      if (entry.pinyin.toLowerCase().includes(q)) return true;
      if (entry.pinyinPlain.toLowerCase().includes(q)) return true;
      if (entry.meaningVi?.toLowerCase().includes(q)) return true;
      if (entry.meaningEn.some((m) => m.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [entries, searchQuery]);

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
  };

  const handleAnimate = () => {
    const writer = writerRef.current;
    if (!writer || loadError) return;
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

  return (
    <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
      {/* Left Column: Searchable HSK Word Picker */}
      <Card25D className="p-4 flex flex-col gap-3">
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

        <div className="max-h-[460px] overflow-y-auto pr-1 space-y-1.5">
          {visibleEntries.map((entry) => {
            const isSelected = selectedWord?.id === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => handleSelectWord(entry)}
                aria-pressed={isSelected}
                className={[
                  'w-full text-left px-3.5 py-2.5 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between gap-2',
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
                <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  HSK {entry.hsk}
                </span>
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
      </Card25D>

      {/* Right Column: Tian Zi Ge (田字格) 2.5D Practice Canvas */}
      <Card25D className="p-6 sm:p-8 flex flex-col items-center gap-6">
        {!selectedWord ? (
          <p className="text-slate-500 font-semibold py-16">
            {t(lang, 'writing.selectWord')}
          </p>
        ) : (
          <>
            {/* Word Metadata Header */}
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

              {/* Multi-character selector pills */}
              {chars.length > 0 && (
                <div
                  role="group"
                  aria-label="Character selector"
                  className="flex items-center gap-2"
                >
                  {chars.map((char, idx) => (
                    <Button25D
                      key={`${char}-${idx}`}
                      size="sm"
                      color={idx === safeCharIndex ? 'coral' : 'white'}
                      aria-pressed={idx === safeCharIndex}
                      onClick={() => setActiveCharIndex(idx)}
                      className="font-hanzi text-lg min-w-[44px] px-3"
                    >
                      {char}
                    </Button25D>
                  ))}
                </div>
              )}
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
  );
}
