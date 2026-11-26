import React, { useMemo } from 'react';
import { Calendar, CheckCircle2, Flame, Play, Sparkles, Target, TrendingUp } from 'lucide-react';
import type { HskLevel } from '../../data/types';
import { ALL_HSK_LEVELS, formatHskLabel } from '../../data/vocabLoader';
import { buildLast14DaysActivity, computeRoadmapSummary } from '../../engine/roadmap';
import type { ProgressState, RoadmapGoal } from '../../storage/progressStore';
import { soundEngine } from '../../audio/soundEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { t } from '../../i18n';

export interface RoadmapScreenProps {
  progress: ProgressState;
  onUpdateRoadmap: (patch: Partial<RoadmapGoal>) => void;
  onJumpToLevel: (level: HskLevel) => void;
}

const DAILY_PACES = [10, 20, 30, 50] as const;

export function RoadmapScreen({
  progress,
  onUpdateRoadmap,
  onJumpToLevel,
}: RoadmapScreenProps): React.JSX.Element {
  const { lang } = progress.preferences;
  const summary = useMemo(() => computeRoadmapSummary(progress), [progress]);
  const last14Days = useMemo(
    () => buildLast14DaysActivity(progress.dailyHistory),
    [progress.dailyHistory],
  );
  const maxDayReviewed = Math.max(1, ...last14Days.map((d) => d.reviewed));
  const hasAnyActivity = last14Days.some((d) => d.reviewed > 0);

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B]">
            {t(lang, 'roadmap.title')}
          </h1>
          <p className="text-sm font-semibold text-slate-500 mt-0.5">
            {t(lang, 'roadmap.subtitle')}
          </p>
        </div>
        <Button25D
          color="mint"
          size="md"
          onClick={() => {
            soundEngine.playPop();
            onJumpToLevel(summary.targetHsk);
          }}
        >
          <Play className="h-4 w-4 fill-current" />
          <span>
            {t(lang, 'roadmap.startTargetLevel', {
              level: formatHskLabel(summary.targetHsk),
            })}
          </span>
        </Button25D>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card25D className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-[#059669]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-500">{t(lang, 'roadmap.totalMastered')}</div>
            <div className="font-display text-2xl font-extrabold text-[#1E293B]">
              {summary.totalMastered}
            </div>
          </div>
        </Card25D>

        <Card25D className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-[#0284C7]">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-500">{t(lang, 'roadmap.totalLearning')}</div>
            <div className="font-display text-2xl font-extrabold text-[#1E293B]">
              {summary.totalLearning}
            </div>
          </div>
        </Card25D>

        <Card25D className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-[#D97706]">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-500">{t(lang, 'roadmap.totalXp')}</div>
            <div className="font-display text-2xl font-extrabold text-[#1E293B]">
              {progress.totalXp.toLocaleString()}
            </div>
          </div>
        </Card25D>

        <Card25D className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-[#EA580C]">
            <Calendar className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-500">{t(lang, 'roadmap.estCompletion')}</div>
            <div className="font-display text-lg font-extrabold text-[#1E293B]">
              {summary.estimatedFinishDate}
            </div>
            <div className="text-[11px] font-bold text-[#EA580C]">
              {t(lang, 'roadmap.daysLeft', { days: summary.estimatedDays })}
            </div>
          </div>
        </Card25D>
      </div>

      {/* Goal Config + 14-day History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card25D className="p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-[#FF7A59]" />
            <h2 className="font-display text-lg font-extrabold text-[#1E293B]">
              {t(lang, 'roadmap.targetLevel')}
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {ALL_HSK_LEVELS.map((lvl) => {
              const active = summary.targetHsk === lvl;
              return (
                <Button25D
                  key={lvl}
                  size="sm"
                  color={active ? 'coral' : 'white'}
                  aria-pressed={active}
                  onClick={() => {
                    soundEngine.playPop();
                    onUpdateRoadmap({ targetHsk: lvl });
                  }}
                >
                  {formatHskLabel(lvl)}
                </Button25D>
              );
            })}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="text-sm font-extrabold text-slate-700">
              {t(lang, 'roadmap.dailyPace')}
            </div>
            <div className="flex flex-wrap gap-2">
              {DAILY_PACES.map((pace) => {
                const active = summary.dailyNewWords === pace;
                return (
                  <Button25D
                    key={pace}
                    size="sm"
                    color={active ? 'sky' : 'white'}
                    aria-pressed={active}
                    onClick={() => {
                      soundEngine.playPop();
                      onUpdateRoadmap({ dailyNewWords: pace });
                    }}
                  >
                    {t(lang, 'roadmap.wordsPerDay', { count: pace })}
                  </Button25D>
                );
              })}
            </div>
          </div>
        </Card25D>

        <Card25D className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-[#FF7A59]" />
              <h2 className="font-display text-lg font-extrabold text-[#1E293B]">
                {t(lang, 'roadmap.activityTitle')}
              </h2>
            </div>
            <span className="rounded-full bg-orange-50 border border-orange-200 px-3 py-0.5 text-xs font-extrabold text-[#EA580C]">
              {t(lang, 'nav.streakDays', { count: progress.dailyStreak })}
            </span>
          </div>

          {!hasAnyActivity ? (
            <div className="flex-1 flex items-center justify-center rounded-2xl bg-slate-50 border-2 border-dashed border-slate-200 p-6 text-center text-sm font-semibold text-slate-500">
              {t(lang, 'roadmap.noActivityYet')}
            </div>
          ) : (
            <div className="flex items-end justify-between gap-1.5 h-36 pt-4">
              {last14Days.map((day) => {
                const heightPct = day.reviewed === 0 ? 8 : Math.max(14, Math.round((day.reviewed / maxDayReviewed) * 100));
                const shortDay = day.date.slice(5);
                return (
                  <div
                    key={day.date}
                    title={`${day.date}: ${t(lang, 'roadmap.reviewedCount', { count: day.reviewed })}`}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={[
                        'w-full max-w-[26px] rounded-t-xl transition-all',
                        day.reviewed > 0
                          ? 'bg-gradient-to-t from-[#FF7A59] to-[#FBBF24] shadow-xs'
                          : 'bg-slate-100',
                      ].join(' ')}
                    />
                    <span className="text-[10px] font-bold text-slate-400 hidden sm:inline">
                      {shortDay.slice(3)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card25D>
      </div>

      {/* HSK 3.0 Level Breakdown */}
      <Card25D className="p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-[#1E293B]">
          {t(lang, 'roadmap.hskProgressTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {summary.levels.map((lvl) => {
            const isTarget = lvl.level === summary.targetHsk;
            return (
              <button
                key={lvl.level}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onJumpToLevel(lvl.level);
                }}
                className={[
                  'text-left rounded-2xl border-2 p-3.5 transition-all cursor-pointer',
                  isTarget
                    ? 'border-[#FF7A59] bg-orange-50/50'
                    : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300',
                ].join(' ')}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-extrabold text-base text-[#1E293B]">
                      {formatHskLabel(lvl.level)}
                    </span>
                    {isTarget && (
                      <span className="rounded-full bg-[#FF7A59] px-2 py-0.5 text-[10px] font-extrabold text-white">
                        GOAL
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    {lvl.mastered + lvl.learning} / {lvl.totalWords}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#38BDF8] transition-all"
                    style={{ width: `${lvl.percent}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </Card25D>
    </div>
  );
}
