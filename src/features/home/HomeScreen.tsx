import React, { useMemo } from 'react';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Flame,
  FolderHeart,
  Gamepad2,
  Globe,
  Layers,
  Map as MapIcon,
  MessageCircle,
  PenTool,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import type { HskLevel, StudyMode } from '../../data/types';
import { ALL_HSK_LEVELS, formatHskLabel } from '../../data/vocabLoader';
import type { ProgressState } from '../../storage/progressStore';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { t } from '../../i18n';

export interface HomeScreenProps {
  progress: ProgressState;
  activeLevel: HskLevel;
  dueCount: number;
  onSelectMode: (mode: StudyMode) => void;
  onSelectLevelAndStudy: (level: HskLevel) => void;
}

interface ModeTile {
  mode: StudyMode;
  titleKey: string;
  descKey: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badgeClass: string;
  hoverBorder: string;
}

const MODE_TILES: readonly ModeTile[] = [
  {
    mode: 'study',
    titleKey: 'nav.study',
    descKey: 'home.studyDesc',
    Icon: Layers,
    badgeClass: 'bg-orange-100 text-[#EA580C] border-orange-200',
    hoverBorder: 'hover:border-[#FF7A59]',
  },
  {
    mode: 'quiz',
    titleKey: 'nav.quiz',
    descKey: 'home.quizDesc',
    Icon: Gamepad2,
    badgeClass: 'bg-amber-100 text-amber-700 border-amber-200',
    hoverBorder: 'hover:border-[#FBBF24]',
  },
  {
    mode: 'tones',
    titleKey: 'nav.tones',
    descKey: 'home.tonesDesc',
    Icon: AudioLines,
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    hoverBorder: 'hover:border-[#10B981]',
  },
  {
    mode: 'writing',
    titleKey: 'nav.writing',
    descKey: 'home.writingDesc',
    Icon: PenTool,
    badgeClass: 'bg-sky-100 text-[#0284C7] border-sky-200',
    hoverBorder: 'hover:border-[#38BDF8]',
  },
  {
    mode: 'dialogue',
    titleKey: 'nav.dialogue',
    descKey: 'home.dialogueDesc',
    Icon: MessageCircle,
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    hoverBorder: 'hover:border-[#10B981]',
  },
  {
    mode: 'dictionary',
    titleKey: 'nav.dictionary',
    descKey: 'home.dictionaryDesc',
    Icon: BookOpen,
    badgeClass: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    hoverBorder: 'hover:border-indigo-400',
  },
  {
    mode: 'roadmap',
    titleKey: 'nav.roadmap',
    descKey: 'home.roadmapDesc',
    Icon: MapIcon,
    badgeClass: 'bg-teal-100 text-teal-700 border-teal-200',
    hoverBorder: 'hover:border-teal-400',
  },
  {
    mode: 'teacher',
    titleKey: 'nav.teacher',
    descKey: 'home.myDecksDesc',
    Icon: FolderHeart,
    badgeClass: 'bg-violet-100 text-violet-700 border-violet-200',
    hoverBorder: 'hover:border-[#8B5CF6]',
  },
  {
    mode: 'community',
    titleKey: 'nav.community',
    descKey: 'home.communityDesc',
    Icon: Globe,
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
    hoverBorder: 'hover:border-rose-400',
  },
];

export function HomeScreen({
  progress,
  activeLevel,
  dueCount,
  onSelectMode,
  onSelectLevelAndStudy,
}: HomeScreenProps): React.JSX.Element {
  const { lang, dailyGoal } = progress.preferences;

  const masteredCount = useMemo(
    () => Object.values(progress.cards).filter((c) => c.status === 'mastered').length,
    [progress.cards],
  );

  return (
    <div className="w-full space-y-6 pb-4">
      {/* Hero Banner */}
      <Card25D className="p-6 sm:p-8 bg-gradient-to-br from-white via-orange-50/40 to-sky-50/50">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100/90 border border-orange-200 px-3 py-1 text-xs font-extrabold text-[#EA580C]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t(lang, 'app.tagline')}</span>
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#1E293B] tracking-tight leading-tight">
              {t(lang, 'home.welcome')}
            </h1>
            <p className="text-sm sm:text-base font-bold text-slate-600 leading-relaxed">
              {t(lang, 'home.subtitle')}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {dueCount > 0 ? (
                <>
                  <Button25D
                    color="coral"
                    size="md"
                    onClick={() => onSelectMode('study')}
                  >
                    <span>{t(lang, 'home.reviewDueNow', { count: dueCount })}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button25D>
                  <Button25D
                    color="sky"
                    size="md"
                    onClick={() => onSelectLevelAndStudy(activeLevel)}
                  >
                    <span>
                      {t(lang, 'home.continueStudy', { level: formatHskLabel(activeLevel) })}
                    </span>
                  </Button25D>
                </>
              ) : (
                <>
                  <Button25D
                    color="coral"
                    size="md"
                    onClick={() => onSelectLevelAndStudy(activeLevel)}
                  >
                    <span>
                      {t(lang, 'home.continueStudy', { level: formatHskLabel(activeLevel) })}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button25D>
                  <Button25D
                    color="white"
                    size="md"
                    onClick={() => onSelectMode('community')}
                  >
                    <Globe className="w-4 h-4 text-rose-500" aria-hidden="true" />
                    <span>{t(lang, 'nav.community')}</span>
                  </Button25D>
                </>
              )}
            </div>
          </div>

          {/* Quick Stats Cluster */}
          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="rounded-2xl bg-white/95 border-2 border-orange-100 p-3.5 sm:p-4 text-center min-w-[96px]">
              <Flame className="w-5 h-5 text-[#EA580C] fill-[#FF7A59] mx-auto mb-1" />
              <div className="font-display font-extrabold text-xl sm:text-2xl text-[#1E293B]">
                {progress.dailyStreak}
              </div>
              <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                {t(lang, 'nav.streakDays', { count: progress.dailyStreak }).replace(/^\d+\s*/, '') ||
                  'Streak'}
              </div>
            </div>
            <div className="rounded-2xl bg-white/95 border-2 border-emerald-100 p-3.5 sm:p-4 text-center min-w-[96px]">
              <Target className="w-5 h-5 text-[#10B981] mx-auto mb-1" />
              <div className="font-display font-extrabold text-xl sm:text-2xl text-[#1E293B]">
                {progress.todayReviewed}/{dailyGoal}
              </div>
              <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                {lang === 'vi' ? 'Hôm nay' : 'Today'}
              </div>
            </div>
            <div className="rounded-2xl bg-white/95 border-2 border-amber-100 p-3.5 sm:p-4 text-center min-w-[96px]">
              <Trophy className="w-5 h-5 text-[#F59E0B] mx-auto mb-1" />
              <div className="font-display font-extrabold text-xl sm:text-2xl text-[#1E293B]">
                {masteredCount}
              </div>
              <div className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                {t(lang, 'roadmap.totalMastered')}
              </div>
            </div>
          </div>
        </div>
      </Card25D>

      {/* Quick HSK 3.0 Level Picker */}
      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg text-[#1E293B]">
          {t(lang, 'home.chooseHsk')}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {ALL_HSK_LEVELS.map((level) => {
            const isActive = level === activeLevel;
            return (
              <button
                key={level}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onSelectLevelAndStudy(level);
                }}
                className={[
                  'rounded-2xl border-2 border-b-[4px] px-3 py-3 text-center font-display font-extrabold text-sm sm:text-base transition-all cursor-pointer active:translate-y-[1px]',
                  isActive
                    ? 'bg-[#1E293B] border-[#0F172A] text-white shadow-xs'
                    : 'bg-white border-slate-200 text-[#1E293B] hover:border-[#FF7A59] hover:bg-orange-50/40',
                ].join(' ')}
              >
                {formatHskLabel(level)}
              </button>
            );
          })}
        </div>
      </section>

      {/* 8-Mode Navigation Grid */}
      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg text-[#1E293B]">
          {t(lang, 'home.chooseMode')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {MODE_TILES.map(({ mode, titleKey, descKey, Icon, badgeClass, hoverBorder }) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onSelectMode(mode);
              }}
              className={[
                'group text-left rounded-3xl bg-white border-2 border-b-[5px] border-slate-200 p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer active:translate-y-[1px] hover:shadow-sm',
                hoverBorder,
              ].join(' ')}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={[
                      'inline-flex h-11 w-11 items-center justify-center rounded-2xl border-2',
                      badgeClass,
                    ].join(' ')}
                  >
                    <Icon className="w-5 h-5" aria-hidden={true} />
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 group-hover:translate-x-0.5 transition-all" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-lg text-[#1E293B]">
                    {t(lang, titleKey)}
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-slate-500 mt-1 leading-relaxed">
                    {t(lang, descKey)}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
