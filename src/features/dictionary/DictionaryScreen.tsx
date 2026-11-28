import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Globe,
  Layers,
  Loader2,
  MessageSquareQuote,
  PenTool,
  Search,
  Turtle,
  Volume2,
  X,
} from 'lucide-react';
import type { HskLevel, Lang, VocabEntry } from '../../data/types';
import { getDisplayMeaning, loadAllHskLevels } from '../../data/vocabLoader';
import {
  fetchTatoebaMandarinSentences,
  type TatoebaSentence,
} from '../../data/tatoebaApi';
import type { WordProgress, WordStatus } from '../../engine/srs';
import {
  filterDictionary,
  type DictionaryStatusFilter,
} from '../../engine/dictionarySearch';
import type { ProgressState } from '../../storage/progressStore';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { TonePinyin } from '../../components/TonePinyin';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { t } from '../../i18n';

export interface DictionaryScreenProps {
  activeLevel: HskLevel;
  entries: VocabEntry[];
  progress: ProgressState;
  onToggleMastered: (vocabId: string) => void;
  onJumpToWriting: (entry: VocabEntry) => void;
  onTtsUnavailable?: () => void;
}

type SearchScope = 'current' | 'all';

const PAGE_SIZE = 60;
const EXAMPLE_CACHE = new Map<string, TatoebaSentence[]>();

const STATUS_FILTERS: readonly DictionaryStatusFilter[] = [
  'all',
  'new',
  'learning',
  'mastered',
];

function getWordStatus(
  vocabId: string,
  cards: Record<string, WordProgress>,
): WordStatus {
  return cards[vocabId]?.status ?? 'new';
}

function StatusBadge({ status, lang }: { status: WordStatus; lang: Lang }) {
  if (status === 'mastered') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-extrabold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        {t(lang, 'dictionary.mastered')}
      </span>
    );
  }
  if (status === 'learning') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-700">
        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
        {t(lang, 'dictionary.learning')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-extrabold text-slate-600">
      <Circle className="w-3 h-3" aria-hidden="true" />
      {t(lang, 'dictionary.new')}
    </span>
  );
}

interface EntryDetailCardProps {
  entry: VocabEntry;
  lang: Lang;
  toneColors: boolean;
  status: WordStatus;
  currentPosition: number;
  totalCount: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSpeak: (text: string, speed: 'normal' | 'slow') => void;
  onToggleMastered: (vocabId: string) => void;
  onJumpToWriting: (entry: VocabEntry) => void;
  onClose?: () => void;
}

function EntryDetailCard({
  entry,
  lang,
  toneColors,
  status,
  currentPosition,
  totalCount,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onSpeak,
  onToggleMastered,
  onJumpToWriting,
  onClose,
}: EntryDetailCardProps) {
  const isMastered = status === 'mastered';
  const [liveExamples, setLiveExamples] = useState<TatoebaSentence[]>([]);
  const [loadingExamples, setLoadingExamples] = useState(false);

  // Fetch up to 2 real-life Mandarin example sentences for the active word (cached in-memory)
  useEffect(() => {
    if (entry.exampleZh) {
      setLiveExamples([]);
      setLoadingExamples(false);
      return;
    }

    const cacheKey = `${lang}:${entry.hanzi}`;
    const cached = EXAMPLE_CACHE.get(cacheKey);
    if (cached) {
      setLiveExamples(cached);
      setLoadingExamples(false);
      return;
    }

    let cancelled = false;
    setLoadingExamples(true);
    setLiveExamples([]);

    void fetchTatoebaMandarinSentences(lang, entry.hanzi, 6)
      .then((rows) => {
        if (cancelled) return;
        const picked = rows.slice(0, 2);
        EXAMPLE_CACHE.set(cacheKey, picked);
        setLiveExamples(picked);
      })
      .catch(() => {
        if (!cancelled) {
          setLiveExamples([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingExamples(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [entry.hanzi, entry.exampleZh, lang]);

  return (
    <Card25D className="p-5 sm:p-7 flex flex-col gap-5">
      {/* Top Row: HSK badge + Status + Position + Close (mobile) */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#FF7A59]/12 border border-[#FF7A59]/30 px-3 py-1 text-xs font-extrabold text-[#EA580C]">
            {entry.hsk === 7 ? t(lang, 'nav.hsk79') : t(lang, 'nav.hskLevel', { level: entry.hsk })}
          </span>
          <StatusBadge status={status} lang={lang} />
        </div>
        <div className="flex items-center gap-2">
          {totalCount > 0 && (
            <span className="text-xs font-extrabold text-slate-400 tabular-nums">
              {currentPosition} / {totalCount}
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Hanzi & Pinyin */}
      <div className="text-center space-y-2 py-2">
        <div className="font-hanzi text-6xl sm:text-7xl font-bold text-[#1E293B] leading-tight select-text">
          {entry.hanzi}
        </div>
        {entry.traditional && entry.traditional !== entry.hanzi && (
          <div className="font-hanzi text-lg font-medium text-slate-400">
            ({entry.traditional})
          </div>
        )}
        <div className="pt-1">
          <TonePinyin
            pinyin={entry.pinyin}
            tones={entry.tones}
            colored={toneColors}
            className="text-xl sm:text-2xl justify-center"
          />
        </div>
        {entry.hanViet && (
          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-3 py-1 text-xs font-extrabold text-violet-700">
              <span className="text-violet-500">{t(lang, 'study.hanViet')}:</span>
              <span>{entry.hanViet}</span>
            </span>
          </div>
        )}
      </div>

      {/* TTS buttons */}
      <div className="grid grid-cols-2 gap-2.5 max-w-md mx-auto w-full">
        <Button25D
          color="sky"
          size="sm"
          onClick={() => onSpeak(entry.hanzi, 'normal')}
        >
          <Volume2 className="w-4 h-4" aria-hidden="true" />
          <span>{t(lang, 'study.listenNormal')}</span>
        </Button25D>
        <Button25D
          color="white"
          size="sm"
          onClick={() => onSpeak(entry.hanzi, 'slow')}
        >
          <Turtle className="w-4 h-4" aria-hidden="true" />
          <span>{t(lang, 'study.listenSlow')}</span>
        </Button25D>
      </div>

      {/* Meanings */}
      <div className="space-y-3 rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4">
        {entry.meaningVi && (
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5">
              Tiếng Việt
            </div>
            <p className="text-base sm:text-lg font-extrabold text-[#1E293B]">
              {entry.meaningVi}
            </p>
          </div>
        )}
        {entry.meaningEn.length > 0 && (
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5">
              English
            </div>
            <p className="text-sm font-bold text-slate-600">
              {entry.meaningEn.join('; ')}
            </p>
          </div>
        )}
      </div>

      {/* Example Sentences Section (curated or live Tatoeba examples with audio!) */}
      <div className="space-y-2.5 rounded-2xl bg-amber-50/50 border border-amber-200/70 p-4">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-800">
          <MessageSquareQuote className="w-4 h-4 text-amber-600" aria-hidden="true" />
          <span>{t(lang, 'dictionary.examplesTitle')}</span>
        </div>

        {entry.exampleZh ? (
          <div className="flex items-start justify-between gap-2.5 rounded-xl bg-white/90 border border-amber-200/60 p-3">
            <div className="min-w-0 space-y-1">
              <div className="font-hanzi font-bold text-base text-[#1E293B] leading-snug">
                {entry.exampleZh}
              </div>
              {entry.exampleVi && (
                <p className="text-xs sm:text-sm font-semibold text-slate-600">
                  {entry.exampleVi}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onSpeak(entry.exampleZh!, 'normal')}
              aria-label={t(lang, 'study.listenNormal')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        ) : loadingExamples ? (
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
            <span>{t(lang, 'dictionary.loadingExamples')}</span>
          </div>
        ) : liveExamples.length > 0 ? (
          <div className="space-y-2">
            {liveExamples.map((ex) => (
              <div
                key={ex.id}
                className="flex items-start justify-between gap-2.5 rounded-xl bg-white/90 border border-amber-200/60 p-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-hanzi font-bold text-base text-[#1E293B] leading-snug">
                    {ex.hanzi}
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-600">
                    {ex.translation}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeak(ex.hanzi, 'normal')}
                  aria-label={t(lang, 'study.listenNormal')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-semibold text-slate-500">
            {t(lang, 'dictionary.noExamples')}
          </p>
        )}
      </div>

      {/* Radical & POS */}
      {(entry.radical || (entry.pos && entry.pos.length > 0)) && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600">
          {entry.radical && (
            <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 border border-slate-200 px-2.5 py-1">
              <span className="text-slate-400">{t(lang, 'study.radical')}:</span>
              <span className="font-hanzi text-sm text-[#1E293B]">{entry.radical}</span>
            </span>
          )}
          {entry.pos &&
            entry.pos.map((part) => (
              <span
                key={part}
                className="rounded-xl bg-sky-50 border border-sky-200 px-2.5 py-1 text-sky-700"
              >
                {part}
              </span>
            ))}
        </div>
      )}

      {/* Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <Button25D
          color="coral"
          size="md"
          fullWidth
          onClick={() => {
            soundEngine.playPop();
            onJumpToWriting(entry);
          }}
        >
          <PenTool className="w-4 h-4" aria-hidden="true" />
          <span>{t(lang, 'study.practiceWriting')}</span>
        </Button25D>
        <Button25D
          color={isMastered ? 'white' : 'mint'}
          size="md"
          fullWidth
          onClick={() => {
            soundEngine.playPop();
            onToggleMastered(entry.id);
          }}
        >
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          <span>
            {isMastered
              ? t(lang, 'dictionary.unmarkMastered')
              : t(lang, 'dictionary.markMastered')}
          </span>
        </Button25D>
      </div>

      {/* Prev / Next Word Navigation (essential on both Mobile Sheet & Desktop!) */}
      {totalCount > 1 && (
        <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
          <Button25D
            color="white"
            size="sm"
            fullWidth
            disabled={!hasPrev}
            onClick={onPrev}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t(lang, 'dictionary.prevWord')}</span>
          </Button25D>
          <Button25D
            color="white"
            size="sm"
            fullWidth
            disabled={!hasNext}
            onClick={onNext}
          >
            <span>{t(lang, 'dictionary.nextWord')}</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button25D>
        </div>
      )}
    </Card25D>
  );
}

export function DictionaryScreen({
  activeLevel,
  entries,
  progress,
  onToggleMastered,
  onJumpToWriting,
  onTtsUnavailable,
}: DictionaryScreenProps): React.JSX.Element {
  const { lang, toneColors } = progress.preferences;

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('current');
  const [statusFilter, setStatusFilter] = useState<DictionaryStatusFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [allEntries, setAllEntries] = useState<VocabEntry[] | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [allLoadError, setAllLoadError] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const handleLoadAll = useCallback(async () => {
    setLoadingAll(true);
    setAllLoadError(false);
    try {
      const loaded = await loadAllHskLevels();
      setAllEntries(loaded);
    } catch {
      setAllLoadError(true);
    } finally {
      setLoadingAll(false);
    }
  }, []);

  const handleSelectScope = useCallback(
    (nextScope: SearchScope) => {
      soundEngine.playPop();
      setScope(nextScope);
      setVisibleCount(PAGE_SIZE);
      if (nextScope === 'all' && !allEntries && !loadingAll) {
        void handleLoadAll();
      }
    },
    [allEntries, loadingAll, handleLoadAll],
  );

  // Reset pagination when filters or level change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, statusFilter, activeLevel, scope]);

  const sourceEntries = scope === 'all' ? (allEntries ?? entries) : entries;

  const filteredEntries = useMemo(
    () => filterDictionary(sourceEntries, query, statusFilter, progress.cards),
    [sourceEntries, query, statusFilter, progress.cards],
  );

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount],
  );

  const selectedIndex = useMemo(() => {
    if (filteredEntries.length === 0) return -1;
    if (selectedId) {
      const idx = filteredEntries.findIndex((item) => item.id === selectedId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [filteredEntries, selectedId]);

  const selectedEntry = selectedIndex >= 0 ? filteredEntries[selectedIndex] : null;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < filteredEntries.length - 1;

  const handlePrevWord = useCallback(() => {
    if (!hasPrev) return;
    soundEngine.playPop();
    const prevItem = filteredEntries[selectedIndex - 1];
    if (prevItem) setSelectedId(prevItem.id);
  }, [hasPrev, filteredEntries, selectedIndex]);

  const handleNextWord = useCallback(() => {
    if (!hasNext) return;
    soundEngine.playPop();
    const nextIdx = selectedIndex + 1;
    const nextItem = filteredEntries[nextIdx];
    if (nextItem) {
      setSelectedId(nextItem.id);
      if (nextIdx >= visibleCount) {
        setVisibleCount((v) => v + PAGE_SIZE);
      }
    }
  }, [hasNext, filteredEntries, selectedIndex, visibleCount]);

  const handleSpeak = useCallback(
    (text: string, speed: 'normal' | 'slow') => {
      const ok = ttsEngine.speakChinese(text, speed);
      if (!ok) {
        onTtsUnavailable?.();
      }
    },
    [onTtsUnavailable],
  );

  const handleRowClick = useCallback((entry: VocabEntry) => {
    soundEngine.playPop();
    setSelectedId(entry.id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  }, []);

  const remainingCount = Math.max(0, filteredEntries.length - visibleEntries.length);

  return (
    <div className="w-full max-w-6xl mx-auto">
      {/* 2-Column Studio: Centered Word Detail Card on Left/Center, Search & Word List on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        {/* Desktop Center Main Stage: Word Detail Card */}
        <div className="hidden lg:block sticky top-20 min-w-0">
          {selectedEntry ? (
            <EntryDetailCard
              entry={selectedEntry}
              lang={lang}
              toneColors={toneColors}
              status={getWordStatus(selectedEntry.id, progress.cards)}
              currentPosition={selectedIndex + 1}
              totalCount={filteredEntries.length}
              hasPrev={hasPrev}
              hasNext={hasNext}
              onPrev={handlePrevWord}
              onNext={handleNextWord}
              onSpeak={handleSpeak}
              onToggleMastered={onToggleMastered}
              onJumpToWriting={onJumpToWriting}
            />
          ) : (
            <Card25D className="p-12 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="font-bold text-slate-500">{t(lang, 'dictionary.selectEntry')}</p>
            </Card25D>
          )}
        </div>

        {/* Right Column (Full-width on Mobile): Search, Filters & Scrollable Word List */}
        <Card25D className="p-4 flex flex-col gap-3.5">
          {/* Search Input */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(lang, 'dictionary.searchPlaceholder')}
              aria-label={t(lang, 'dictionary.searchPlaceholder')}
              className="w-full rounded-xl bg-slate-50 border-2 border-slate-200 pl-10 pr-9 py-2.5 text-sm font-bold text-[#1E293B] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#FF7A59] transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Scope Toggle (Current HSK vs All HSK) */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              aria-pressed={scope === 'current'}
              onClick={() => handleSelectScope('current')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-extrabold border-2 transition-all cursor-pointer',
                scope === 'current'
                  ? 'bg-[#1E293B] border-[#0F172A] text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white',
              ].join(' ')}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activeLevel === 7
                  ? t(lang, 'nav.hsk79')
                  : t(lang, 'nav.hskLevel', { level: activeLevel })}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={scope === 'all'}
              onClick={() => handleSelectScope('all')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-extrabold border-2 transition-all cursor-pointer',
                scope === 'all'
                  ? 'bg-[#38BDF8] border-[#0284C7] text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white',
              ].join(' ')}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t(lang, 'dictionary.allHsk')}</span>
            </button>
          </div>

          {/* Status Filter Pills */}
          <div className="grid grid-cols-4 gap-1">
            {STATUS_FILTERS.map((filterKey) => {
              const isSelected = statusFilter === filterKey;
              return (
                <button
                  key={filterKey}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    soundEngine.playPop();
                    setStatusFilter(filterKey);
                  }}
                  className={[
                    'rounded-xl px-1.5 py-1.5 text-[11px] font-extrabold border transition-all cursor-pointer truncate text-center',
                    isSelected
                      ? 'bg-[#FF7A59] border-[#EA580C] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white',
                  ].join(' ')}
                >
                  {t(lang, `dictionary.${filterKey}`)}
                </button>
              );
            })}
          </div>

          {/* Results Count */}
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-400 px-0.5">
            <span>{t(lang, 'dictionary.resultsCount', { count: filteredEntries.length })}</span>
            {loadingAll && (
              <span className="inline-flex items-center gap-1 text-[#0284C7]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading...</span>
              </span>
            )}
          </div>

          {allLoadError && scope === 'all' && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-center justify-between gap-2 text-xs font-bold text-rose-700">
              <span>{t(lang, 'app.loadError')}</span>
              <Button25D color="coral" size="sm" onClick={() => void handleLoadAll()}>
                {t(lang, 'app.retry')}
              </Button25D>
            </div>
          )}

          {/* Scrollable Word List */}
          {visibleEntries.length === 0 && !loadingAll ? (
            <div className="py-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-500">
                {t(lang, 'dictionary.noResults')}
              </p>
            </div>
          ) : (
            <div className="max-h-[540px] overflow-y-auto pr-1 space-y-1.5">
              {visibleEntries.map((entry) => {
                const status = getWordStatus(entry.id, progress.cards);
                const isSelected = selectedEntry?.id === entry.id;
                const meaning = getDisplayMeaning(entry, lang);

                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleRowClick(entry)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={[
                      'w-full text-left rounded-xl px-3 py-2.5 border-2 transition-all cursor-pointer flex items-center justify-between gap-2.5',
                      isSelected
                        ? 'bg-[#FFF5F2] border-[#FF7A59] shadow-xs'
                        : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200',
                    ].join(' ')}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-hanzi text-xl font-bold text-[#1E293B]">
                          {entry.hanzi}
                        </span>
                        <TonePinyin
                          pinyin={entry.pinyin}
                          tones={entry.tones}
                          colored={toneColors}
                          className="text-xs font-bold"
                        />
                      </div>
                      <p className="text-xs font-semibold text-slate-600 truncate mt-0.5">
                        {meaning}
                      </p>
                    </div>

                    <div className="shrink-0">
                      <StatusBadge status={status} lang={lang} />
                    </div>
                  </button>
                );
              })}

              {remainingCount > 0 && (
                <div className="pt-2 pb-1">
                  <Button25D
                    color="white"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      soundEngine.playPop();
                      setVisibleCount((prev) => prev + PAGE_SIZE);
                    }}
                  >
                    {t(lang, 'dictionary.loadMore')} (+{remainingCount})
                  </Button25D>
                </div>
              )}
            </div>
          )}
        </Card25D>
      </div>

      {/* Mobile Full-Screen Detail Modal with Prev / Next Navigation */}
      {mobileSheetOpen && selectedEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedEntry.hanzi}
          className="lg:hidden fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <EntryDetailCard
              entry={selectedEntry}
              lang={lang}
              toneColors={toneColors}
              status={getWordStatus(selectedEntry.id, progress.cards)}
              currentPosition={selectedIndex + 1}
              totalCount={filteredEntries.length}
              hasPrev={hasPrev}
              hasNext={hasNext}
              onPrev={handlePrevWord}
              onNext={handleNextWord}
              onSpeak={handleSpeak}
              onToggleMastered={onToggleMastered}
              onJumpToWriting={(entry) => {
                setMobileSheetOpen(false);
                onJumpToWriting(entry);
              }}
              onClose={() => setMobileSheetOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
