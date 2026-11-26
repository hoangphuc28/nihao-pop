import React from 'react';
import {
  AudioLines,
  BellRing,
  BookOpen,
  Flame,
  Gamepad2,
  Languages,
  Layers,
  PenTool,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HskLevel, StudyMode } from '../data/types';
import type { ProgressState } from '../storage/progressStore';
import { soundEngine } from '../audio/soundEngine';
import { t } from '../i18n';

export interface WorkspaceShellProps {
  activeMode: StudyMode;
  activeLevel: HskLevel;
  dueCount: number;
  progress: ProgressState;
  onSelectMode: (mode: StudyMode) => void;
  onSelectLevel: (level: HskLevel) => void;
  onToggleLang: () => void;
  onToggleSfx: () => void;
  children: React.ReactNode;
}

const HSK_LEVELS: readonly HskLevel[] = [1, 2, 3, 4, 5, 6];

interface NavItemConfig {
  mode: StudyMode;
  labelKey: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  { mode: 'study', labelKey: 'nav.study', Icon: Layers },
  { mode: 'quiz', labelKey: 'nav.quiz', Icon: Gamepad2 },
  { mode: 'tones', labelKey: 'nav.tones', Icon: AudioLines },
  { mode: 'writing', labelKey: 'nav.writing', Icon: PenTool },
  { mode: 'dictionary', labelKey: 'nav.dictionary', Icon: BookOpen },
];

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <img
        src="/icon-192.svg"
        alt="NihaoPop icon"
        width={compact ? 32 : 38}
        height={compact ? 32 : 38}
        className={compact ? 'w-8 h-8 drop-shadow-xs' : 'w-9 h-9 drop-shadow-xs'}
      />
      <span
        className={[
          'font-display font-extrabold tracking-tight leading-none',
          compact ? 'text-xl' : 'text-2xl',
        ].join(' ')}
      >
        <span className="text-[#1E293B]">Nihao</span>
        <span className="bg-gradient-to-r from-[#FF5A5F] via-[#FF7A59] to-[#F59E0B] bg-clip-text text-transparent">
          Pop
        </span>
      </span>
    </div>
  );
}

export function WorkspaceShell({
  activeMode,
  activeLevel,
  dueCount,
  progress,
  onSelectMode,
  onSelectLevel,
  onToggleLang,
  onToggleSfx,
  children,
}: WorkspaceShellProps): React.JSX.Element {
  const { lang, sfxEnabled, dailyGoal } = progress.preferences;
  const goalPct = Math.min(100, Math.round((progress.todayReviewed / Math.max(1, dailyGoal)) * 100));

  return (
    <div className="study-canvas min-h-screen w-full text-[#1E293B] flex flex-col">
      {/* Desktop Fixed Left Sidebar (240px / w-60) */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 z-30 bg-white/92 backdrop-blur-md border-r-2 border-slate-200/90 px-4 py-5 justify-between">
        <div className="space-y-6">
          <div className="px-1">
            <BrandMark />
          </div>

          <nav aria-label="Sidebar navigation" className="space-y-1.5">
            {NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
              const isActive = activeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    soundEngine.playPop();
                    onSelectMode(mode);
                  }}
                  className={[
                    'w-full flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-display font-bold text-base transition-all cursor-pointer border-2',
                    isActive
                      ? 'bg-[#FF7A59] border-[#EA580C] border-b-[4px] text-white bevel-25d shadow-xs'
                      : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100/90 hover:text-[#1E293B]',
                  ].join(' ')}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
                  <span>{t(lang, labelKey)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Stats & Controls */}
        <div className="space-y-3">
          {/* Streak & Daily Goal */}
          <div className="rounded-2xl bg-slate-50/95 border-2 border-slate-200/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="inline-flex items-center gap-1.5 text-[#EA580C]">
                <Flame className="w-4 h-4 fill-[#FF7A59] text-[#EA580C]" aria-hidden="true" />
                <span>{t(lang, 'nav.streakDays', { count: progress.dailyStreak })}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <Target className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                <span>
                  {t(lang, 'nav.dailyGoal', {
                    done: progress.todayReviewed,
                    goal: dailyGoal,
                  })}
                </span>
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progress.todayReviewed}
              aria-valuemin={0}
              aria-valuemax={dailyGoal}
              className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>

          {/* Lang & Sound toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onToggleLang();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 border-b-[3px] border-b-slate-300 px-2.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50 active:translate-y-[1px] cursor-pointer"
            >
              <Languages className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              <span>{lang === 'vi' ? 'VI / EN' : 'EN / VI'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleSfx}
              aria-label={sfxEnabled ? t(lang, 'nav.soundOn') : t(lang, 'nav.soundOff')}
              title={sfxEnabled ? t(lang, 'nav.soundOn') : t(lang, 'nav.soundOff')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-b-[3px] px-2.5 py-2 text-xs font-extrabold active:translate-y-[1px] cursor-pointer',
                sfxEnabled
                  ? 'bg-emerald-50 border-emerald-200 border-b-emerald-300 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 border-b-slate-300 text-slate-500',
              ].join(' ')}
            >
              {sfxEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{sfxEnabled ? 'SFX' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Top Slim Bar (Desktop h-14, Mobile 2-row compact header) */}
      <header className="sticky top-0 z-20 lg:pl-60 bg-white/88 backdrop-blur-md border-b-2 border-slate-200/80">
        {/* Mobile Row 1: Brand + Streak + Lang/Sound */}
        <div className="flex lg:hidden items-center justify-between px-4 pt-2.5 pb-1.5 gap-2">
          <BrandMark compact />
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-1 text-xs font-extrabold text-[#EA580C]">
              <Flame className="w-3.5 h-3.5 fill-[#FF7A59]" aria-hidden="true" />
              <span>{progress.dailyStreak}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onToggleLang();
              }}
              aria-label="Toggle language"
              className="rounded-xl bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onToggleSfx}
              aria-label={sfxEnabled ? t(lang, 'nav.soundOn') : t(lang, 'nav.soundOff')}
              className="rounded-xl bg-slate-100 border border-slate-200 p-1.5 text-slate-700 cursor-pointer"
            >
              {sfxEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Shared HSK 1–6 Level Selector + Active-Level Due Badge (h-14 on desktop) */}
        <div className="h-12 lg:h-14 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div
            role="group"
            aria-label="HSK levels"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1"
          >
            {HSK_LEVELS.map((level) => {
              const isSelected = activeLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    soundEngine.playPop();
                    onSelectLevel(level);
                  }}
                  className={[
                    'shrink-0 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold border-2 transition-all cursor-pointer',
                    isSelected
                      ? 'bg-[#1E293B] border-[#0F172A] text-white shadow-xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-[#1E293B]',
                  ].join(' ')}
                >
                  {t(lang, 'nav.hskLevel', { level })}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onSelectMode('study');
            }}
            className={[
              'shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-extrabold border-2 transition-all cursor-pointer',
              dueCount > 0
                ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#EA580C] hover:bg-[#FFEDD5]'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100',
            ].join(' ')}
          >
            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t(lang, 'nav.dueBadge', { count: dueCount })}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-60 pb-24 lg:pb-8">
        <div className="px-4 sm:px-6 pt-5 sm:pt-6">
          {children}
        </div>
      </main>

      {/* Mobile Fixed 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t-2 border-slate-200/90 px-2 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          {NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
            const isActive = activeMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  soundEngine.playPop();
                  onSelectMode(mode);
                }}
                className={[
                  'flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 px-1 text-[11px] font-extrabold transition-colors cursor-pointer',
                  isActive
                    ? 'bg-[#FF7A59]/12 text-[#EA580C]'
                    : 'text-slate-500 hover:text-slate-800',
                ].join(' ')}
              >
                <Icon className="w-5 h-5" aria-hidden={true} />
                <span className="truncate max-w-full">{t(lang, labelKey)}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
