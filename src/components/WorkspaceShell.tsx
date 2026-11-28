import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  BellRing,
  BookOpen,
  ChevronDown,
  Flame,
  Folder,
  FolderHeart,
  Gamepad2,
  Globe,
  Home,
  Languages,
  Layers,
  Map as MapIcon,
  Menu,
  PenTool,
  Target,
  UserCircle2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { HskLevel, StudyMode } from '../data/types';
import { ALL_HSK_LEVELS, formatHskLabel } from '../data/vocabLoader';
import type { ProgressState } from '../storage/progressStore';
import type { TeacherDeck } from '../storage/teacherStore';
import { soundEngine } from '../audio/soundEngine';
import { t } from '../i18n';

export interface AuthUserSummary {
  id: string;
  email?: string;
  displayName?: string;
  avatarUrl?: string;
  role?: 'student' | 'teacher';
}

export interface WorkspaceShellProps {
  activeMode: StudyMode;
  activeLevel: HskLevel;
  dueCount: number;
  progress: ProgressState;
  user?: AuthUserSummary | null;
  syncing?: boolean;
  isLoading?: boolean;
  guestActionsLeft?: number | null;
  activeCustomDeckTitle?: string | null;
  personalDecks?: TeacherDeck[];
  onSelectMode: (mode: StudyMode) => void;
  onSelectLevel: (level: HskLevel) => void;
  onSelectCustomDeck?: (deck: TeacherDeck) => void;
  onToggleLang: () => void;
  onToggleSfx: () => void;
  onOpenAuth?: () => void;
  onOpenAccount?: () => void;
  onSignOut?: () => void;
  onExitCustomDeck?: () => void;
  children: React.ReactNode;
}

interface NavItemConfig {
  mode: StudyMode;
  labelKey: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const SIDEBAR_CORE_NAV_ITEMS: readonly NavItemConfig[] = [
  { mode: 'home', labelKey: 'nav.home', Icon: Home },
  { mode: 'study', labelKey: 'nav.study', Icon: Layers },
  { mode: 'quiz', labelKey: 'nav.quiz', Icon: Gamepad2 },
  { mode: 'tones', labelKey: 'nav.tones', Icon: AudioLines },
  { mode: 'writing', labelKey: 'nav.writing', Icon: PenTool },
  { mode: 'dictionary', labelKey: 'nav.dictionary', Icon: BookOpen },
];

const MOBILE_BOTTOM_NAV_ITEMS: readonly NavItemConfig[] = [
  { mode: 'study', labelKey: 'nav.study', Icon: Layers },
  { mode: 'quiz', labelKey: 'nav.quiz', Icon: Gamepad2 },
  { mode: 'tones', labelKey: 'nav.tones', Icon: AudioLines },
  { mode: 'writing', labelKey: 'nav.writing', Icon: PenTool },
  { mode: 'dictionary', labelKey: 'nav.dictionary', Icon: BookOpen },
];

const EXTRA_NAV_ITEMS: readonly NavItemConfig[] = [
  { mode: 'roadmap', labelKey: 'nav.roadmap', Icon: MapIcon },
  { mode: 'teacher', labelKey: 'nav.teacher', Icon: FolderHeart },
  { mode: 'community', labelKey: 'nav.community', Icon: Globe },
];

function BrandMark({
  compact = false,
  iconOnly = false,
  onClick,
}: {
  compact?: boolean;
  iconOnly?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 select-none cursor-pointer text-left focus:outline-none"
    >
      <img
        src="/icon-192.svg"
        alt="NihaoPop icon"
        width={compact ? 30 : 36}
        height={compact ? 30 : 36}
        className={compact ? 'w-7.5 h-7.5 drop-shadow-xs shrink-0' : 'w-9 h-9 drop-shadow-xs shrink-0'}
      />
      {!iconOnly && (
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
      )}
    </button>
  );
}

export function WorkspaceShell({
  activeMode,
  activeLevel,
  dueCount,
  progress,
  user = null,
  isLoading = false,
  activeCustomDeckTitle = null,
  personalDecks = [],
  onSelectMode,
  onSelectLevel,
  onSelectCustomDeck,
  onToggleLang,
  onToggleSfx,
  onOpenAuth,
  onOpenAccount,
  onExitCustomDeck,
  children,
}: WorkspaceShellProps): React.JSX.Element {
  const { lang, sfxEnabled, dailyGoal } = progress.preferences;
  const [deckPickerOpen, setDeckPickerOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const deckPickerRef = useRef<HTMLDivElement | null>(null);

  const playablePersonalDecks = personalDecks.filter((d) => d.items.length > 0);
  const isStudyMode =
    activeMode === 'study' ||
    activeMode === 'quiz' ||
    activeMode === 'tones' ||
    activeMode === 'writing' ||
    activeMode === 'dictionary';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!deckPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (deckPickerRef.current && !deckPickerRef.current.contains(e.target as Node)) {
        setDeckPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [deckPickerOpen]);

  const goalPct = Math.min(
    100,
    Math.round((progress.todayReviewed / Math.max(1, dailyGoal)) * 100),
  );

  const desktopPadLeft = 'lg:pl-60';

  return (
    <div className="study-canvas min-h-screen w-full text-[#1E293B] flex flex-col">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 z-30 bg-white/92 backdrop-blur-md border-r-2 border-slate-200/90 py-4 px-4 justify-between overflow-x-hidden overflow-y-auto">
        <div className="space-y-5">
          {/* Sidebar Brand Header */}
          <div className="flex items-center px-1">
            <BrandMark
              onClick={() => {
                soundEngine.playPop();
                onSelectMode('home');
              }}
            />
          </div>

          <nav aria-label="Sidebar navigation" className="space-y-1">
            {SIDEBAR_CORE_NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
              const isActive = activeMode === mode;
              const label = t(lang, labelKey);
              return (
                <button
                  key={mode}
                  type="button"
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    soundEngine.playPop();
                    onSelectMode(mode);
                  }}
                  className={[
                    'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl font-display font-bold text-base transition-all cursor-pointer border-2',
                    isActive
                      ? 'bg-[#FF7A59] border-[#EA580C] border-b-[4px] text-white bevel-25d shadow-xs'
                      : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100/90 hover:text-[#1E293B]',
                  ].join(' ')}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}

            <div className="my-2.5 border-t border-slate-200/80" />

            {EXTRA_NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
              const isActive = activeMode === mode;
              const label = t(lang, labelKey);
              return (
                <button
                  key={mode}
                  type="button"
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    soundEngine.playPop();
                    onSelectMode(mode);
                  }}
                  className={[
                    'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl font-display font-bold text-base transition-all cursor-pointer border-2',
                    isActive
                      ? 'bg-[#38BDF8] border-[#0284C7] border-b-[4px] text-white bevel-25d shadow-xs'
                      : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100/90 hover:text-[#1E293B]',
                  ].join(' ')}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Clean Minimal Bottom Streak + Daily Goal Card */}
        <div className="pt-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onSelectMode('roadmap');
            }}
            className="w-full text-left rounded-2xl bg-slate-50/95 hover:bg-slate-100/80 border-2 border-slate-200/90 p-3 space-y-2 transition-colors cursor-pointer"
          >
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
              className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Navigation Drawer (smooth spring slide + backdrop fade) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.9 }}
              className="relative z-10 w-[280px] max-w-[85vw] h-full bg-white border-r-2 border-slate-200 shadow-2xl flex flex-col justify-between p-4 overflow-y-auto will-change-transform"
            >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <BrandMark
                  compact
                  onClick={() => {
                    soundEngine.playPop();
                    onSelectMode('home');
                    setMobileMenuOpen(false);
                  }}
                />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#1E293B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav aria-label="Mobile drawer navigation" className="space-y-1">
                {SIDEBAR_CORE_NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
                  const isActive = activeMode === mode;
                  const label = t(lang, labelKey);
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        soundEngine.playPop();
                        onSelectMode(mode);
                        setMobileMenuOpen(false);
                      }}
                      className={[
                        'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl font-display font-bold text-base transition-all cursor-pointer border-2',
                        isActive
                          ? 'bg-[#FF7A59] border-[#EA580C] border-b-[4px] text-white bevel-25d shadow-xs'
                          : 'bg-transparent border-transparent text-slate-700 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}

                <div className="my-2.5 border-t border-slate-200/80" />

                {EXTRA_NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
                  const isActive = activeMode === mode;
                  const label = t(lang, labelKey);
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        soundEngine.playPop();
                        onSelectMode(mode);
                        setMobileMenuOpen(false);
                      }}
                      className={[
                        'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl font-display font-bold text-base transition-all cursor-pointer border-2',
                        isActive
                          ? 'bg-[#38BDF8] border-[#0284C7] border-b-[4px] text-white bevel-25d shadow-xs'
                          : 'bg-transparent border-transparent text-slate-700 hover:bg-slate-100',
                      ].join(' ')}
                    >
                      <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Mobile Drawer Footer: Streak + Lang + SFX */}
            <div className="pt-4 mt-4 border-t border-slate-100 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onSelectMode('roadmap');
                  setMobileMenuOpen(false);
                }}
                className="w-full text-left rounded-2xl bg-slate-50 border-2 border-slate-200 p-3 space-y-2 cursor-pointer"
              >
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
                <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#34D399]"
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    onToggleLang();
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 text-xs font-extrabold text-slate-700 cursor-pointer"
                >
                  <Languages className="w-4 h-4 text-[#38BDF8]" />
                  <span>{lang === 'vi' ? 'Tiếng Việt' : 'English'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleSfx}
                  className={[
                    'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-extrabold cursor-pointer',
                    sfxEnabled
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-100 border-slate-200 text-slate-500',
                  ].join(' ')}
                >
                  {sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>SFX</span>
                </button>
              </div>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Top Slim Bar */}
      <header
        className={[
          'sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b-2 border-slate-200/80',
          desktopPadLeft,
        ].join(' ')}
      >
        {/* Mobile Row 1: Airy, clutter-free header with Drawer Menu button + Brand + Due + Account */}
        <div className="flex lg:hidden items-center justify-between px-3.5 h-14 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setMobileMenuOpen(true);
              }}
              aria-label="Open menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50 border-2 border-slate-200 text-slate-700 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandMark
              compact
              onClick={() => {
                soundEngine.playPop();
                onSelectMode('home');
              }}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onSelectMode('study');
              }}
              className={[
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold border-2 cursor-pointer',
                dueCount > 0
                  ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#EA580C]'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700',
              ].join(' ')}
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dueCount}</span>
            </button>

            {(onOpenAuth || onOpenAccount) && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  if (user) onOpenAccount?.();
                  else onOpenAuth?.();
                }}
                aria-label={user ? t(lang, 'account.title') : t(lang, 'auth.signIn')}
                className={[
                  'inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 cursor-pointer',
                  user
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-[#FF7A59] border-[#EA580C] text-white',
                ].join(' ')}
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <UserCircle2 className="w-5 h-5" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Contextual Top Bar: On mobile only visible in study modes; on desktop always visible */}
        <div
          className={[
            'px-3.5 lg:px-6 items-center justify-between gap-2.5',
            isStudyMode
              ? 'flex h-12 lg:h-14 border-t border-slate-100 lg:border-t-0'
              : 'hidden lg:flex lg:h-14',
          ].join(' ')}
        >
          {isStudyMode ? (
            <div className="flex items-center gap-2 min-w-0 w-full lg:w-auto">
              <div
                role="group"
                aria-label="HSK levels"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1"
              >
                {ALL_HSK_LEVELS.map((level) => {
                  const isSelected = !activeCustomDeckTitle && activeLevel === level;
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
                        'shrink-0 rounded-full px-3 sm:px-3.5 py-1 sm:py-1.5 text-xs sm:text-sm font-display font-bold border-2 transition-all cursor-pointer',
                        isSelected
                          ? 'bg-[#1E293B] border-[#0F172A] text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-[#1E293B]',
                      ].join(' ')}
                    >
                      {formatHskLabel(level)}
                    </button>
                  );
                })}
              </div>

              {/* Quick Personal Deck Switcher — stays next to HSK levels and shows active deck title */}
              {(playablePersonalDecks.length > 0 || activeCustomDeckTitle) && onSelectCustomDeck && (
                <div ref={deckPickerRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setDeckPickerOpen((prev) => !prev);
                    }}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer max-w-[130px] sm:max-w-[200px] lg:max-w-[240px]',
                      activeCustomDeckTitle
                        ? 'bg-[#8B5CF6] border-[#6D28D9] text-white shadow-xs'
                        : 'bg-violet-50 hover:bg-violet-100 border-violet-200 text-violet-800',
                    ].join(' ')}
                  >
                    <FolderHeart
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeCustomDeckTitle ? 'text-white' : 'text-violet-600'
                      }`}
                    />
                    <span className="truncate">
                      {activeCustomDeckTitle || t(lang, 'nav.teacher')}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeCustomDeckTitle ? 'text-white/85' : 'text-violet-500'
                      }`}
                    />
                  </button>

                  <AnimatePresence>
                    {deckPickerOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: 'easeOut' }}
                        className="absolute right-0 lg:left-0 lg:right-auto mt-2 w-64 max-w-[calc(100vw-2rem)] max-h-72 overflow-y-auto rounded-2xl bg-white border-2 border-slate-200 shadow-lg p-1.5 z-40 space-y-1 origin-top-right lg:origin-top-left"
                      >
                      {activeCustomDeckTitle && onExitCustomDeck && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            onExitCustomDeck();
                            setDeckPickerOpen(false);
                          }}
                          className="w-full text-left rounded-xl px-3 py-2 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer flex items-center gap-2 text-xs font-extrabold text-slate-600 border-b border-slate-100 mb-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t(lang, 'nav.exitCustomDeck')}</span>
                        </button>
                      )}
                      {playablePersonalDecks.map((deck) => (
                        <button
                          key={deck.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            onSelectCustomDeck(deck);
                            setDeckPickerOpen(false);
                          }}
                          className="w-full text-left rounded-xl px-3 py-2 hover:bg-violet-50 transition-colors cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#1E293B] truncate">
                              {deck.title || (lang === 'vi' ? 'Bộ từ mới' : 'New Deck')}
                            </div>
                            {deck.folder && (
                              <div className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-600">
                                <Folder className="w-2.5 h-2.5" />
                                <span>{deck.folder}</span>
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-600">
                            {deck.items.length}
                          </span>
                        </button>
                      ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          ) : (
            <div className="font-display font-extrabold text-base sm:text-lg text-[#1E293B] truncate">
              {t(lang, `nav.${activeMode}`)}
            </div>
          )}

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onSelectMode('study');
              }}
              className={[
                'shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1 sm:py-1.5 text-xs sm:text-sm font-extrabold border-2 transition-all cursor-pointer',
                dueCount > 0
                  ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#EA580C] hover:bg-[#FFEDD5]'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100',
              ].join(' ')}
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t(lang, 'nav.dueBadge', { count: dueCount })}</span>
            </button>

            {/* Desktop compact Lang + SFX + Account controls neatly grouped in Top Bar */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onToggleLang();
              }}
              title={lang === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
              className="hidden lg:inline-flex h-9 items-center gap-1.5 rounded-full bg-white border-2 border-slate-200 px-3 text-xs font-extrabold text-slate-700 hover:border-slate-300 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>{lang.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSfx}
              aria-label={sfxEnabled ? t(lang, 'nav.soundOn') : t(lang, 'nav.soundOff')}
              title={sfxEnabled ? t(lang, 'nav.soundOn') : t(lang, 'nav.soundOff')}
              className={[
                'hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-full border-2 transition-colors cursor-pointer',
                sfxEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-600 hover:bg-emerald-100'
                  : 'bg-slate-100 border-slate-200 text-slate-400 hover:text-slate-600',
              ].join(' ')}
            >
              {sfxEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {(onOpenAuth || onOpenAccount) && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  if (user) onOpenAccount?.();
                  else onOpenAuth?.();
                }}
                aria-label={user ? t(lang, 'account.title') : t(lang, 'auth.signIn')}
                title={user ? t(lang, 'account.title') : t(lang, 'auth.signIn')}
                className={[
                  'hidden lg:inline-flex items-center justify-center relative h-9 w-9 rounded-full border-2 transition-all cursor-pointer',
                  user
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:border-emerald-400'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-[#FF7A59] hover:text-[#EA580C]',
                ].join(' ')}
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    className="h-8 w-8 rounded-full object-cover"
                  />
                ) : user ? (
                  <span className="font-display font-extrabold text-sm">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </span>
                ) : (
                  <UserCircle2 className="w-5 h-5" aria-hidden="true" />
                )}
                {user && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 border-2 border-white"
                  />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Zero-shift Top Page Loading Bar (absolute overlay so header height never jumps!) */}
        {isLoading && (
          <div
            role="progressbar"
            aria-label="Loading"
            className="pointer-events-none absolute bottom-0 inset-x-0 h-[3px] bg-orange-100/80 overflow-hidden"
          >
            <div className="h-full w-1/3 bg-gradient-to-r from-[#FF7A59] via-[#FBBF24] to-[#10B981] animate-pulse rounded-full" />
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main
        className={[
          'flex-1 pb-24 lg:pb-8 transition-[padding] duration-200 ease-out',
          desktopPadLeft,
        ].join(' ')}
      >
        <div className="px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5">{children}</div>
      </main>

      {/* Mobile Fixed 5-Tab Bottom Navigation Bar (optimized thumb targets) */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/96 backdrop-blur-md border-t-2 border-slate-200/90 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          {MOBILE_BOTTOM_NAV_ITEMS.map(({ mode, labelKey, Icon }) => {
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
                  'flex flex-col items-center justify-center gap-1 rounded-2xl min-h-[52px] py-1.5 px-1 text-[11px] font-extrabold transition-all cursor-pointer active:scale-95',
                  isActive
                    ? 'bg-[#FF7A59]/14 text-[#EA580C] shadow-xs'
                    : 'text-slate-500 hover:text-slate-800',
                ].join(' ')}
              >
                <Icon className="w-5 h-5" aria-hidden={true} />
                <span className="truncate max-w-full leading-none">{t(lang, labelKey)}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
