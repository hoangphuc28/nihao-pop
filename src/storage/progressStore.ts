import type { HskLevel, Lang } from '../data/types';
import {
  clampEaseFactor,
  DAY_MS,
  DEFAULT_EASE_FACTOR,
  reviewCard,
  type SrsRating,
  type WordProgress,
  type WordStatus,
} from '../engine/srs';

export const STORAGE_KEY = 'nihaopop_progress_v1';

export interface UserPreferences {
  lang: Lang;
  sfxEnabled: boolean;
  autoPlayTts: boolean;
  showPinyin: boolean;
  toneColors: boolean;
  activeHskLevel: HskLevel;
  dailyGoal: number;
}

export interface RoadmapGoal {
  targetHsk: HskLevel;
  dailyNewWords: number;
  targetDate: string | null;
}

export interface DailyActivityRecord {
  date: string;
  reviewed: number;
  correct: number;
  xp: number;
}

export interface ProgressState {
  cards: Record<string, WordProgress>;
  dailyStreak: number;
  lastStudiedDate: string | null;
  todayReviewed: number;
  totalXp: number;
  preferences: UserPreferences;
  roadmap?: RoadmapGoal;
  dailyHistory?: Record<string, DailyActivityRecord>;
}

const SRS_XP: Record<SrsRating, number> = {
  again: 2,
  good: 10,
  easy: 15,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isHskLevel(value: unknown): value is HskLevel {
  return (
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5 ||
    value === 6 ||
    value === 7
  );
}

function isWordStatus(value: unknown): value is WordStatus {
  return value === 'new' || value === 'learning' || value === 'mastered';
}

function toLocalDateString(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPreviousLocalDateString(timestamp: number): string {
  const date = new Date(timestamp);
  const yesterday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return toLocalDateString(yesterday.getTime());
}

function applyStudyDayStats(
  state: ProgressState,
  now: number,
): Pick<ProgressState, 'dailyStreak' | 'lastStudiedDate' | 'todayReviewed'> {
  const today = toLocalDateString(now);

  if (state.lastStudiedDate === today) {
    return {
      dailyStreak: Math.max(1, state.dailyStreak),
      lastStudiedDate: today,
      todayReviewed: state.todayReviewed + 1,
    };
  }

  const yesterday = getPreviousLocalDateString(now);
  if (state.lastStudiedDate === yesterday) {
    return {
      dailyStreak: state.dailyStreak + 1,
      lastStudiedDate: today,
      todayReviewed: 1,
    };
  }

  return {
    dailyStreak: 1,
    lastStudiedDate: today,
    todayReviewed: 1,
  };
}

function sanitizeCard(raw: unknown): WordProgress | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const status: WordStatus = isWordStatus(raw.status) ? raw.status : 'learning';
  const intervalDays = isNonNegativeFinite(raw.intervalDays) ? raw.intervalDays : 0;
  const easeFactor =
    typeof raw.easeFactor === 'number' && Number.isFinite(raw.easeFactor)
      ? clampEaseFactor(raw.easeFactor)
      : DEFAULT_EASE_FACTOR;
  const reps = isNonNegativeFinite(raw.reps) ? Math.floor(raw.reps) : 0;
  const dueAt = typeof raw.dueAt === 'number' && Number.isFinite(raw.dueAt) ? raw.dueAt : 0;
  const correctCount = isNonNegativeFinite(raw.correctCount) ? Math.floor(raw.correctCount) : 0;
  const wrongCount = isNonNegativeFinite(raw.wrongCount) ? Math.floor(raw.wrongCount) : 0;

  return {
    status,
    intervalDays,
    easeFactor,
    reps,
    dueAt,
    correctCount,
    wrongCount,
  };
}

function sanitizePreferences(raw: unknown, defaults: UserPreferences): UserPreferences {
  if (!isPlainObject(raw)) {
    return defaults;
  }

  return {
    lang: raw.lang === 'vi' || raw.lang === 'en' ? raw.lang : defaults.lang,
    sfxEnabled: typeof raw.sfxEnabled === 'boolean' ? raw.sfxEnabled : defaults.sfxEnabled,
    autoPlayTts: typeof raw.autoPlayTts === 'boolean' ? raw.autoPlayTts : defaults.autoPlayTts,
    showPinyin: typeof raw.showPinyin === 'boolean' ? raw.showPinyin : defaults.showPinyin,
    toneColors: typeof raw.toneColors === 'boolean' ? raw.toneColors : defaults.toneColors,
    activeHskLevel: isHskLevel(raw.activeHskLevel) ? raw.activeHskLevel : defaults.activeHskLevel,
    dailyGoal:
      typeof raw.dailyGoal === 'number' && Number.isFinite(raw.dailyGoal) && raw.dailyGoal > 0
        ? Math.floor(raw.dailyGoal)
        : defaults.dailyGoal,
  };
}

function appendDailyHistory(
  history: Record<string, DailyActivityRecord> | undefined,
  date: string,
  correct: boolean,
  xpDelta: number,
): Record<string, DailyActivityRecord> {
  const prev = history?.[date] ?? { date, reviewed: 0, correct: 0, xp: 0 };
  const next: Record<string, DailyActivityRecord> = {
    ...(history ?? {}),
    [date]: {
      date,
      reviewed: prev.reviewed + 1,
      correct: prev.correct + (correct ? 1 : 0),
      xp: prev.xp + xpDelta,
    },
  };
  // Keep latest 30 days
  const keys = Object.keys(next).sort();
  if (keys.length > 30) {
    for (const oldKey of keys.slice(0, keys.length - 30)) {
      delete next[oldKey];
    }
  }
  return next;
}

function sanitizeRoadmap(raw: unknown): RoadmapGoal {
  if (!isPlainObject(raw)) {
    return { targetHsk: 3, dailyNewWords: 20, targetDate: null };
  }
  return {
    targetHsk: isHskLevel(raw.targetHsk) ? raw.targetHsk : 3,
    dailyNewWords:
      typeof raw.dailyNewWords === 'number' &&
      Number.isFinite(raw.dailyNewWords) &&
      raw.dailyNewWords >= 5 &&
      raw.dailyNewWords <= 100
        ? Math.floor(raw.dailyNewWords)
        : 20,
    targetDate:
      typeof raw.targetDate === 'string' && raw.targetDate.length > 0 ? raw.targetDate : null,
  };
}

function sanitizeDailyHistory(raw: unknown): Record<string, DailyActivityRecord> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, DailyActivityRecord> = {};
  for (const [date, item] of Object.entries(raw)) {
    if (!isPlainObject(item)) continue;
    result[date] = {
      date,
      reviewed: isNonNegativeFinite(item.reviewed) ? Math.floor(item.reviewed) : 0,
      correct: isNonNegativeFinite(item.correct) ? Math.floor(item.correct) : 0,
      xp: isNonNegativeFinite(item.xp) ? Math.floor(item.xp) : 0,
    };
  }
  return result;
}

export function createDefaultProgress(): ProgressState {
  return {
    cards: {},
    dailyStreak: 0,
    lastStudiedDate: null,
    todayReviewed: 0,
    totalXp: 0,
    preferences: {
      lang: 'vi',
      sfxEnabled: true,
      autoPlayTts: true,
      showPinyin: true,
      toneColors: true,
      activeHskLevel: 1,
      dailyGoal: 20,
    },
    roadmap: {
      targetHsk: 3,
      dailyNewWords: 20,
      targetDate: null,
    },
    dailyHistory: {},
  };
}

export function loadProgress(): ProgressState {
  const defaults = createDefaultProgress();

  try {
    const rawText = localStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      return defaults;
    }

    const parsed: unknown = JSON.parse(rawText);
    if (!isPlainObject(parsed)) {
      return defaults;
    }

    const cards: Record<string, WordProgress> = {};
    if (isPlainObject(parsed.cards)) {
      for (const [vocabId, rawCard] of Object.entries(parsed.cards)) {
        const sanitized = sanitizeCard(rawCard);
        if (sanitized) {
          cards[vocabId] = sanitized;
        }
      }
    }

    return {
      cards,
      dailyStreak: isNonNegativeFinite(parsed.dailyStreak)
        ? Math.floor(parsed.dailyStreak)
        : defaults.dailyStreak,
      lastStudiedDate:
        typeof parsed.lastStudiedDate === 'string' && parsed.lastStudiedDate.length > 0
          ? parsed.lastStudiedDate
          : defaults.lastStudiedDate,
      todayReviewed: isNonNegativeFinite(parsed.todayReviewed)
        ? Math.floor(parsed.todayReviewed)
        : defaults.todayReviewed,
      totalXp: isNonNegativeFinite(parsed.totalXp) ? Math.floor(parsed.totalXp) : defaults.totalXp,
      preferences: sanitizePreferences(parsed.preferences, defaults.preferences),
      roadmap: sanitizeRoadmap(parsed.roadmap),
      dailyHistory: sanitizeDailyHistory(parsed.dailyHistory),
    };
  } catch {
    return defaults;
  }
}

export function saveProgress(state: ProgressState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode access errors so study sessions stay responsive.
  }
}

export function recordSrsReview(
  state: ProgressState,
  vocabId: string,
  rating: SrsRating,
  now: number = Date.now(),
): ProgressState {
  const updatedCard = reviewCard(state.cards[vocabId], rating, now);
  const dayStats = applyStudyDayStats(state, now);
  const xpEarned = SRS_XP[rating];
  const today = toLocalDateString(now);

  return {
    ...state,
    ...dayStats,
    totalXp: state.totalXp + xpEarned,
    dailyHistory: appendDailyHistory(state.dailyHistory, today, rating !== 'again', xpEarned),
    cards: {
      ...state.cards,
      [vocabId]: updatedCard,
    },
  };
}

/**
 * Record practice from non-SRS modes (Quiz, Tones, Writing).
 * Promotes unstudied/'new' cards to 'learning' (due now) without disturbing existing SRS schedules.
 */
export function recordPracticeActivity(
  state: ProgressState,
  vocabId: string,
  correct: boolean,
  xpDelta: number = correct ? 10 : 2,
  now: number = Date.now(),
): ProgressState {
  const prev = state.cards[vocabId];
  const nextCorrect = (prev?.correctCount ?? 0) + (correct ? 1 : 0);
  const nextWrong = (prev?.wrongCount ?? 0) + (correct ? 0 : 1);

  let nextCard: WordProgress;
  if (!prev || prev.status === 'new') {
    nextCard = {
      status: 'learning',
      intervalDays: prev?.intervalDays ?? 0,
      easeFactor: prev?.easeFactor ?? DEFAULT_EASE_FACTOR,
      reps: prev?.reps ?? 0,
      dueAt: now,
      correctCount: nextCorrect,
      wrongCount: nextWrong,
    };
  } else if (prev.intervalDays > 0) {
    // Preserve existing SRS schedule fields while tracking practice accuracy
    nextCard = {
      ...prev,
      correctCount: nextCorrect,
      wrongCount: nextWrong,
    };
  } else {
    // Non-SRS practice mastery tracking: promote at >= 2 correct (> wrong), demote on mistake
    const nextStatus: WordProgress['status'] = !correct
      ? 'learning'
      : nextCorrect >= 2 && nextCorrect > nextWrong
        ? 'mastered'
        : prev.status;
    nextCard = {
      ...prev,
      status: nextStatus,
      dueAt: !correct ? now : prev.dueAt,
      correctCount: nextCorrect,
      wrongCount: nextWrong,
    };
  }

  const dayStats = applyStudyDayStats(state, now);
  const today = toLocalDateString(now);

  return {
    ...state,
    ...dayStats,
    totalXp: state.totalXp + xpDelta,
    dailyHistory: appendDailyHistory(state.dailyHistory, today, correct, xpDelta),
    cards: {
      ...state.cards,
      [vocabId]: nextCard,
    },
  };
}

export function toggleMastered(
  state: ProgressState,
  vocabId: string,
  now: number = Date.now(),
): ProgressState {
  const prev = state.cards[vocabId];
  const isCurrentlyMastered = prev?.status === 'mastered';

  const nextCard: WordProgress = isCurrentlyMastered
    ? {
        status: 'learning',
        intervalDays: 1,
        easeFactor: prev.easeFactor,
        reps: prev.reps,
        dueAt: now,
        correctCount: prev.correctCount,
        wrongCount: prev.wrongCount,
      }
    : {
        status: 'mastered',
        intervalDays: Math.max(30, prev?.intervalDays ?? 0),
        easeFactor: prev?.easeFactor ?? DEFAULT_EASE_FACTOR,
        reps: prev?.reps ?? 0,
        dueAt: now + 30 * DAY_MS,
        correctCount: prev?.correctCount ?? 0,
        wrongCount: prev?.wrongCount ?? 0,
      };

  return {
    ...state,
    cards: {
      ...state.cards,
      [vocabId]: nextCard,
    },
  };
}

export function updatePreferences(
  state: ProgressState,
  patch: Partial<UserPreferences>,
): ProgressState {
  return {
    ...state,
    preferences: {
      ...state.preferences,
      ...patch,
    },
  };
}

export function updateRoadmap(
  state: ProgressState,
  patch: Partial<RoadmapGoal>,
): ProgressState {
  const current: RoadmapGoal = state.roadmap ?? {
    targetHsk: 3,
    dailyNewWords: 20,
    targetDate: null,
  };
  return {
    ...state,
    roadmap: {
      ...current,
      ...patch,
    },
  };
}
