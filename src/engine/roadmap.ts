import type { HskLevel } from '../data/types';
import type { DailyActivityRecord, ProgressState } from '../storage/progressStore';

export const HSK30_WORD_COUNTS: Record<HskLevel, number> = {
  1: 506,
  2: 750,
  3: 953,
  4: 972,
  5: 1059,
  6: 1123,
  7: 5606,
};

export interface LevelProgressSummary {
  level: HskLevel;
  totalWords: number;
  mastered: number;
  learning: number;
  percent: number;
}

export interface RoadmapSummary {
  targetHsk: HskLevel;
  dailyNewWords: number;
  targetTotalWords: number;
  targetStudiedWords: number;
  remainingWords: number;
  estimatedDays: number;
  estimatedFinishDate: string;
  totalMastered: number;
  totalLearning: number;
  levels: LevelProgressSummary[];
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeRoadmapSummary(
  progress: ProgressState,
  now: number = Date.now(),
): RoadmapSummary {
  const targetHsk: HskLevel = progress.roadmap?.targetHsk ?? 3;
  const dailyNewWords = Math.max(5, progress.roadmap?.dailyNewWords ?? 20);

  const levelBuckets: Record<HskLevel, { mastered: number; learning: number }> = {
    1: { mastered: 0, learning: 0 },
    2: { mastered: 0, learning: 0 },
    3: { mastered: 0, learning: 0 },
    4: { mastered: 0, learning: 0 },
    5: { mastered: 0, learning: 0 },
    6: { mastered: 0, learning: 0 },
    7: { mastered: 0, learning: 0 },
  };

  let totalMastered = 0;
  let totalLearning = 0;

  for (const [vocabId, card] of Object.entries(progress.cards)) {
    if (card.status === 'mastered') totalMastered++;
    else if (card.status === 'learning') totalLearning++;

    const m = vocabId.match(/^hsk([1-7])-/);
    if (m) {
      const lvl = Number(m[1]) as HskLevel;
      if (card.status === 'mastered') levelBuckets[lvl].mastered++;
      else if (card.status === 'learning') levelBuckets[lvl].learning++;
    }
  }

  const levels: LevelProgressSummary[] = ([1, 2, 3, 4, 5, 6, 7] as HskLevel[]).map((level) => {
    const totalWords = HSK30_WORD_COUNTS[level];
    const mastered = levelBuckets[level].mastered;
    const learning = levelBuckets[level].learning;
    const percent = Math.min(100, Math.round(((mastered + learning * 0.4) / totalWords) * 100));
    return { level, totalWords, mastered, learning, percent };
  });

  let targetTotalWords = 0;
  let targetStudiedWords = 0;
  for (const item of levels) {
    if (item.level <= targetHsk) {
      targetTotalWords += item.totalWords;
      targetStudiedWords += item.mastered + item.learning;
    }
  }

  const remainingWords = Math.max(0, targetTotalWords - targetStudiedWords);
  const estimatedDays = remainingWords === 0 ? 0 : Math.ceil(remainingWords / dailyNewWords);
  const finishDate = new Date(now);
  finishDate.setDate(finishDate.getDate() + estimatedDays);

  return {
    targetHsk,
    dailyNewWords,
    targetTotalWords,
    targetStudiedWords,
    remainingWords,
    estimatedDays,
    estimatedFinishDate: toLocalDateKey(finishDate),
    totalMastered,
    totalLearning,
    levels,
  };
}

export function buildLast14DaysActivity(
  history: Record<string, DailyActivityRecord> | undefined,
  now: number = Date.now(),
): DailyActivityRecord[] {
  const days: DailyActivityRecord[] = [];
  const base = new Date(now);
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset);
    const key = toLocalDateKey(d);
    days.push(history?.[key] ?? { date: key, reviewed: 0, correct: 0, xp: 0 });
  }
  return days;
}
