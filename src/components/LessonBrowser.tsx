import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Folder, Layers, Plus } from 'lucide-react';
import type { Lang, VocabEntry } from '../data/types';
import { splitIntoDecks } from '../engine/srs';
import type { ProgressState } from '../storage/progressStore';
import { getDeckFolders, type TeacherDeck } from '../storage/teacherStore';
import { soundEngine } from '../audio/soundEngine';
import { t } from '../i18n';

export interface LessonBrowserProps {
  lang: Lang;
  hskEntries: VocabEntry[];
  progress: ProgressState;
  activeUnitNumber: number | null;
  isCustomDeckActive?: boolean;
  activeCustomDeckId?: string | null;
  personalDecks?: TeacherDeck[];
  personalFolders?: string[];
  onSelectHskUnit: (unitIndex: number) => void;
  onStudyPersonalDeck?: (deck: TeacherDeck) => void;
  onOpenCustomDecks?: () => void;
  rightAction?: React.ReactNode;
  groupLabel?: string;
  className?: string;
}

export function LessonBrowser({
  lang,
  hskEntries,
  progress,
  activeUnitNumber,
  isCustomDeckActive = false,
  activeCustomDeckId = null,
  personalDecks = [],
  personalFolders = [],
  onSelectHskUnit,
  onStudyPersonalDeck,
  onOpenCustomDecks,
  rightAction,
  groupLabel,
  className = '',
}: LessonBrowserProps): React.JSX.Element | null {
  const [activeTab, setActiveTab] = useState<'hsk' | 'personal'>(() =>
    isCustomDeckActive ? 'personal' : 'hsk',
  );
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  const hskDecks = useMemo(() => splitIntoDecks(hskEntries, 20), [hskEntries]);

  const activeCustomDeck = useMemo(
    () =>
      activeCustomDeckId
        ? personalDecks.find((d) => d.id === activeCustomDeckId) ?? null
        : null,
    [personalDecks, activeCustomDeckId],
  );

  const activeSummaryLabel = isCustomDeckActive && activeCustomDeck
    ? activeCustomDeck.title || (lang === 'vi' ? 'Bộ từ cá nhân' : 'Personal Deck')
    : activeUnitNumber !== null
      ? t(lang, 'study.lessonLabel', { index: activeUnitNumber })
      : t(lang, 'study.unitDeck');

  const folderNames = useMemo(() => {
    const set = new Set<string>(personalFolders);
    for (const d of personalDecks) {
      for (const f of getDeckFolders(d)) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [personalFolders, personalDecks]);

  const filteredPersonalDecks = useMemo(() => {
    if (selectedFolder === '__all__') return personalDecks;
    if (selectedFolder === '__none__') {
      return personalDecks.filter((d) => getDeckFolders(d).length === 0);
    }
    return personalDecks.filter((d) => getDeckFolders(d).includes(selectedFolder));
  }, [personalDecks, selectedFolder]);

  if (hskDecks.length === 0 && personalDecks.length === 0) {
    return null;
  }

  return (
    <div
      role={groupLabel ? 'group' : undefined}
      aria-label={groupLabel}
      className={[
        'w-full rounded-3xl bg-white/90 border-2 border-slate-200/90 p-3.5 sm:p-5 shadow-xs',
        className,
      ].join(' ')}
    >
      {/* Mobile Compact Accordion Toggle Header (always expanded on desktop lg+) */}
      <button
        type="button"
        aria-expanded={mobileOpen}
        onClick={() => {
          soundEngine.playPop();
          setMobileOpen((prev) => !prev);
        }}
        className="lg:hidden w-full flex items-center justify-between gap-2.5 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={[
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
              isCustomDeckActive
                ? 'bg-violet-50 border-violet-200 text-violet-600'
                : 'bg-sky-50 border-sky-200 text-[#0284C7]',
            ].join(' ')}
          >
            {isCustomDeckActive ? (
              <Folder className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Layers className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-slate-400 leading-none mb-0.5">
              {lang === 'vi' ? 'Chọn bài học / Bộ từ' : 'Choose Lesson / Deck'}
            </div>
            <div className="font-display font-extrabold text-sm text-[#1E293B] truncate">
              {activeSummaryLabel}
            </div>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-600 shrink-0">
          <span>{mobileOpen ? (lang === 'vi' ? 'Thu gọn' : 'Hide') : (lang === 'vi' ? 'Đổi bài' : 'Switch')}</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${mobileOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* Smoothly Collapsible Body on Mobile, Always Open on Desktop */}
      <div
        className={[
          'grid transition-[grid-template-rows,opacity] duration-250 ease-out',
          mobileOpen
            ? 'grid-rows-[1fr] opacity-100'
            : 'grid-rows-[0fr] opacity-0 lg:grid-rows-[1fr] lg:opacity-100',
        ].join(' ')}
      >
      <div className="overflow-hidden">
      <div
        className={
          mobileOpen
            ? 'mt-3.5 pt-3.5 border-t border-slate-100 space-y-4 lg:mt-0 lg:pt-0 lg:border-t-0'
            : 'space-y-4'
        }
      >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              setActiveTab('hsk');
            }}
            className={[
              'inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-display font-extrabold border-2 transition-colors cursor-pointer',
              activeTab === 'hsk'
                ? 'bg-sky-50 border-sky-300 text-[#0284C7]'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
            ].join(' ')}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>{t(lang, 'study.unitDeck')}</span>
            <span className="text-xs opacity-75">({hskDecks.length})</span>
          </button>

          {personalDecks.length > 0 && onStudyPersonalDeck && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setActiveTab('personal');
              }}
              className={[
                'inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-display font-extrabold border-2 transition-colors cursor-pointer',
                activeTab === 'personal'
                  ? 'bg-violet-50 border-violet-300 text-violet-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
              ].join(' ')}
            >
              <Folder className="w-4 h-4" aria-hidden="true" />
              <span>{t(lang, 'teacher.personalDecks')}</span>
              <span className="text-xs opacity-75">({personalDecks.length})</span>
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
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-display font-extrabold border-2 border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 hover:border-violet-300 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t(lang, 'study.createCustomDeck')}</span>
            </button>
          )}
          {rightAction}
        </div>
      </div>

      {activeTab === 'personal' && personalDecks.length > 0 && onStudyPersonalDeck ? (
        <div className="space-y-3">
          {folderNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setSelectedFolder('__all__');
                }}
                className={[
                  'rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                  selectedFolder === '__all__'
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
                  setSelectedFolder('__none__');
                }}
                className={[
                  'rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                  selectedFolder === '__none__'
                    ? 'bg-[#1E293B] border-[#0F172A] text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300',
                ].join(' ')}
              >
                {t(lang, 'teacher.noFolder')}
              </button>
              {folderNames.map((fname) => (
                <button
                  key={fname}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setSelectedFolder(fname);
                  }}
                  className={[
                    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                    selectedFolder === fname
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
                    setMobileOpen(false);
                  }}
                  className={[
                    'flex flex-col justify-between gap-2 p-3.5 rounded-2xl border-2 border-b-[4px] text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-[2px] active:border-b-2',
                    isCurrentDeck
                      ? 'bg-[#8B5CF6] border-[#6D28D9] text-white bevel-25d'
                      : 'bg-slate-50/70 border-slate-200 border-b-slate-300 text-[#1E293B] hover:bg-white hover:border-violet-300',
                  ].join(' ')}
                >
                  <div className="space-y-1">
                    {deck.folder && (
                      <span
                        className={[
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold',
                          isCurrentDeck
                            ? 'bg-white/20 text-white'
                            : 'bg-violet-100 text-violet-700',
                        ].join(' ')}
                      >
                        <Folder className="h-2.5 w-2.5" />
                        <span>{deck.folder}</span>
                      </span>
                    )}
                    <div className="font-display font-extrabold text-sm sm:text-base leading-tight truncate">
                      {deck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck')}
                    </div>
                  </div>
                  <span
                    className={[
                      'text-xs font-extrabold',
                      isCurrentDeck ? 'text-white/85' : 'text-slate-500',
                    ].join(' ')}
                  >
                    {t(lang, 'teacher.wordCount', { count: deck.items.length })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {hskDecks.map((deck) => {
            const learnedCount = deck.entries.filter((entry) => {
              const st = progress.cards[entry.id]?.status;
              return st === 'learning' || st === 'mastered';
            }).length;
            const isActive = !isCustomDeckActive && activeUnitNumber === deck.index;
            const isFullyLearned =
              deck.entries.length > 0 && learnedCount === deck.entries.length;
            const pct =
              deck.entries.length > 0
                ? Math.round((learnedCount / deck.entries.length) * 100)
                : 0;

            return (
              <button
                key={deck.index}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  soundEngine.playPop();
                  onSelectHskUnit(deck.index);
                  setMobileOpen(false);
                }}
                className={[
                  'flex flex-col gap-2 p-3 sm:p-3.5 rounded-2xl border-2 border-b-[4px] font-display font-bold text-left transition-all cursor-pointer select-none active:translate-y-[2px] active:border-b-2',
                  isActive
                    ? 'bg-[#0284C7] border-[#0369A1] text-white bevel-25d'
                    : isFullyLearned
                      ? 'bg-emerald-50/70 border-emerald-200 border-b-emerald-300 text-slate-800 hover:bg-emerald-50'
                      : 'bg-slate-50/70 border-slate-200 border-b-slate-300 text-slate-700 hover:bg-white hover:border-slate-300',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-extrabold">
                    {isFullyLearned && (
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#10B981]'}`}
                      />
                    )}
                    <span>{t(lang, 'study.lessonLabel', { index: deck.index })}</span>
                  </span>
                  <span
                    className={[
                      'text-xs font-extrabold px-2 py-0.5 rounded-lg tabular-nums',
                      isActive
                        ? 'bg-white/20 text-white'
                        : isFullyLearned
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-white border border-slate-200 text-slate-500',
                    ].join(' ')}
                  >
                    {learnedCount}/{deck.entries.length}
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
      </div>
      </div>
    </div>
  );
}
