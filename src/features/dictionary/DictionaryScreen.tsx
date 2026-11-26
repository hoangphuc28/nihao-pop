import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Globe,
  Layers,
  Loader2,
  PenTool,
  Search,
  Turtle,
  Volume2,
  X,
} from 'lucide-react';
import type { HskLevel, Lang, VocabEntry } from '../../data/types';
import { getDisplayMeaning, loadAllHskLevels } from '../../data/vocabLoader';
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
  onSpeak,
  onToggleMastered,
  onJumpToWriting,
  onClose,
}: EntryDetailCardProps) {
  const isMastered = status === 'mastered';

  return (
    <Card25D className="p-6 flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#FF7A59]/12 border border-[#FF7A59]/30 px-3 py-1 text-xs font-extrabold text-[#EA580C]">
            {t(lang, 'nav.hskLevel', { level: entry.hsk })}
          </span>
          <StatusBadge status={status} lang={lang} />
        </div>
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

      {/* Main Hanzi & Pinyin */}
      <div className="text-center space-y-2 py-2">
        <div className="font-hanzi text-6xl font-bold text-[#1E293B] leading-tight select-text">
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
            className="text-xl justify-center"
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
      <div className="grid grid-cols-2 gap-2.5">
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
            <p className="text-base font-extrabold text-[#1E293B]">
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
      <div className="flex flex-col gap-2.5 pt-1">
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

  const selectedEntry = useMemo(() => {
    if (selectedId) {
      const found = filteredEntries.find((item) => item.id === selectedId);
      if (found) return found;
    }
    return filteredEntries[0] ?? null;
  }, [filteredEntries, selectedId]);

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
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Search & Filter Controls */}
      <Card25D className="p-4 sm:p-5 space-y-4">
        <div className="relative">
          <Search
            className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, 'dictionary.searchPlaceholder')}
            aria-label={t(lang, 'dictionary.searchPlaceholder')}
            className="w-full rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-[#FF7A59] focus:bg-white pl-12 pr-11 py-3 text-base font-bold text-[#1E293B] placeholder:text-slate-400 outline-none transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Scope toggle */}
          <div className="inline-flex items-center rounded-2xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => handleSelectScope('current')}
              aria-pressed={scope === 'current'}
              className={[
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-all cursor-pointer',
                scope === 'current'
                  ? 'bg-white text-[#EA580C] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {t(lang, 'dictionary.currentHsk')} ({t(lang, 'nav.hskLevel', { level: activeLevel })})
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectScope('all')}
              aria-pressed={scope === 'all'}
              className={[
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-all cursor-pointer',
                scope === 'all'
                  ? 'bg-white text-[#EA580C] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              {loadingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{t(lang, 'dictionary.allHsk')}</span>
            </button>
          </div>

          {/* Mastery filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setStatusFilter(filter);
                  }}
                  aria-pressed={active}
                  className={[
                    'rounded-full px-3.5 py-1.5 text-xs font-extrabold border-2 transition-all cursor-pointer',
                    active
                      ? 'bg-[#FF7A59] border-[#EA580C] text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                  ].join(' ')}
                >
                  {t(lang, `dictionary.${filter}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
          <span>{t(lang, 'dictionary.resultsCount', { count: filteredEntries.length })}</span>
          {allLoadError && scope === 'all' && (
            <button
              type="button"
              onClick={() => void handleLoadAll()}
              className="text-[#EA580C] hover:underline cursor-pointer"
            >
              {t(lang, 'app.retry')}
            </button>
          )}
        </div>
      </Card25D>

      {/* Main Split-Pane Content */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
        {/* Left: Word List */}
        <div className="space-y-2.5">
          {filteredEntries.length === 0 ? (
            <Card25D className="p-10 text-center space-y-2">
              <BookOpen className="w-10 h-10 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-base font-extrabold text-slate-600">
                {t(lang, 'dictionary.noResults')}
              </p>
            </Card25D>
          ) : (
            <>
              <div className="space-y-2">
                {visibleEntries.map((entry) => {
                  const isSelected = selectedEntry?.id === entry.id;
                  const status = getWordStatus(entry.id, progress.cards);

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => handleRowClick(entry)}
                      className={[
                        'w-full text-left rounded-2xl p-3.5 sm:p-4 border-2 transition-all cursor-pointer flex items-center justify-between gap-3',
                        isSelected
                          ? 'bg-white border-[#FF7A59] border-b-[5px] border-b-[#EA580C] shadow-sm'
                          : 'bg-white/90 border-slate-200/90 border-b-[4px] border-b-slate-300/80 hover:border-slate-300 hover:bg-white',
                      ].join(' ')}
                    >
                      <div className="min-w-0 flex items-center gap-3.5">
                        <span className="font-hanzi text-2xl sm:text-3xl font-bold text-[#1E293B] shrink-0">
                          {entry.hanzi}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <TonePinyin
                            pinyin={entry.pinyin}
                            tones={entry.tones}
                            colored={toneColors}
                            className="text-sm"
                          />
                          <p className="text-sm font-bold text-slate-600 truncate">
                            {getDisplayMeaning(entry, lang)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-500">
                          HSK {entry.hsk}
                        </span>
                        <StatusBadge status={status} lang={lang} />
                      </div>
                    </button>
                  );
                })}
              </div>

              {remainingCount > 0 && (
                <div className="pt-2 flex justify-center">
                  <Button25D
                    color="white"
                    size="md"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  >
                    {t(lang, 'dictionary.loadMore')} ({remainingCount})
                  </Button25D>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right: Desktop Detail Card */}
        <div className="hidden lg:block sticky top-20">
          {selectedEntry ? (
            <EntryDetailCard
              entry={selectedEntry}
              lang={lang}
              toneColors={toneColors}
              status={getWordStatus(selectedEntry.id, progress.cards)}
              onSpeak={handleSpeak}
              onToggleMastered={onToggleMastered}
              onJumpToWriting={onJumpToWriting}
            />
          ) : (
            <Card25D className="p-8 text-center text-slate-500 font-bold">
              {t(lang, 'dictionary.selectEntry')}
            </Card25D>
          )}
        </div>
      </div>

      {/* Mobile Detail Sheet */}
      {mobileSheetOpen && selectedEntry && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end justify-center bg-slate-900/45 backdrop-blur-xs p-3"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <EntryDetailCard
              entry={selectedEntry}
              lang={lang}
              toneColors={toneColors}
              status={getWordStatus(selectedEntry.id, progress.cards)}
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
