import type { WordProgress } from '../engine/srs';
import { supabase } from '../lib/supabase';
import {
  createDefaultProgress,
  type DailyActivityRecord,
  type ProgressState,
} from './progressStore';

/**
 * Merge local (guest) progress with cloud progress without losing any studied cards or streak.
 */
export function mergeProgressStates(
  local: ProgressState,
  remote: Partial<ProgressState> | null,
): ProgressState {
  if (!remote) return local;

  const mergedCards: Record<string, WordProgress> = { ...(remote.cards ?? {}) };
  for (const [vocabId, localCard] of Object.entries(local.cards)) {
    const remoteCard = mergedCards[vocabId];
    if (!remoteCard) {
      mergedCards[vocabId] = localCard;
      continue;
    }
    const localTotal = localCard.correctCount + localCard.wrongCount;
    const remoteTotal = remoteCard.correctCount + remoteCard.wrongCount;
    mergedCards[vocabId] = localTotal >= remoteTotal ? localCard : remoteCard;
  }

  const mergedHistory: Record<string, DailyActivityRecord> = {
    ...(remote.dailyHistory ?? {}),
  };
  for (const [date, localDay] of Object.entries(local.dailyHistory ?? {})) {
    const remoteDay = mergedHistory[date];
    if (!remoteDay || localDay.reviewed >= remoteDay.reviewed) {
      mergedHistory[date] = localDay;
    }
  }

  const lastStudiedDate =
    [local.lastStudiedDate, remote.lastStudiedDate]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  return {
    cards: mergedCards,
    dailyStreak: Math.max(local.dailyStreak, remote.dailyStreak ?? 0),
    lastStudiedDate,
    todayReviewed: Math.max(local.todayReviewed, remote.todayReviewed ?? 0),
    totalXp: Math.max(local.totalXp, remote.totalXp ?? 0),
    preferences: {
      ...createDefaultProgress().preferences,
      ...(remote.preferences ?? {}),
      ...local.preferences,
    },
    roadmap: remote.roadmap ?? local.roadmap,
    dailyHistory: mergedHistory,
  };
}

export async function pullCloudProgress(userId: string): Promise<Partial<ProgressState> | null> {
  if (!supabase) return null;

  const [profileRes, cardsRes, pathRes, sessionsRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('user_word_progress').select('*').eq('user_id', userId),
    supabase.from('learning_paths').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('study_sessions')
      .select('studied_on, items_reviewed, correct_count, xp_earned')
      .eq('user_id', userId)
      .order('studied_on', { ascending: false })
      .limit(60),
  ]);

  if (profileRes.error && cardsRes.error) {
    return null;
  }

  const cards: Record<string, WordProgress> = {};
  for (const row of cardsRes.data ?? []) {
    cards[row.vocab_id] = {
      status: row.status,
      intervalDays: row.interval_days,
      easeFactor: row.ease_factor,
      reps: row.reps,
      dueAt: Number(row.due_at),
      correctCount: row.correct_count,
      wrongCount: row.wrong_count,
    };
  }

  const dailyHistory: Record<string, DailyActivityRecord> = {};
  for (const row of sessionsRes.data ?? []) {
    const date = String(row.studied_on);
    const prev = dailyHistory[date] ?? { date, reviewed: 0, correct: 0, xp: 0 };
    dailyHistory[date] = {
      date,
      reviewed: prev.reviewed + (row.items_reviewed ?? 0),
      correct: prev.correct + (row.correct_count ?? 0),
      xp: prev.xp + (row.xp_earned ?? 0),
    };
  }

  const profile = profileRes.data;
  const path = pathRes.data;

  return {
    cards,
    dailyStreak: profile?.daily_streak ?? 0,
    lastStudiedDate: profile?.last_studied_date ?? null,
    todayReviewed: profile?.today_reviewed ?? 0,
    totalXp: profile?.total_xp ?? 0,
    preferences: profile?.preferences ?? undefined,
    roadmap: path
      ? {
          targetHsk: path.target_hsk,
          dailyNewWords: path.daily_new_words,
          targetDate: path.target_date ?? null,
        }
      : undefined,
    dailyHistory,
  };
}

export async function pushCloudProgress(
  userId: string,
  state: ProgressState,
  userMeta?: { displayName?: string; avatarUrl?: string },
): Promise<boolean> {
  if (!supabase) return false;

  try {
    const profilePayload = {
      id: userId,
      display_name: userMeta?.displayName ?? null,
      avatar_url: userMeta?.avatarUrl ?? null,
      preferences: state.preferences,
      daily_streak: state.dailyStreak,
      last_studied_date: state.lastStudiedDate,
      today_reviewed: state.todayReviewed,
      total_xp: state.totalXp,
      updated_at: new Date().toISOString(),
    };

    const tasks: PromiseLike<unknown>[] = [
      supabase.from('profiles').upsert(profilePayload, { onConflict: 'id' }),
    ];

    if (state.roadmap) {
      tasks.push(
        supabase.from('learning_paths').upsert(
          {
            user_id: userId,
            target_hsk: state.roadmap.targetHsk,
            daily_new_words: state.roadmap.dailyNewWords,
            target_date: state.roadmap.targetDate,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        ),
      );
    }

    const cardEntries = Object.entries(state.cards);
    if (cardEntries.length > 0) {
      const rows = cardEntries.map(([vocabId, card]) => ({
        user_id: userId,
        vocab_id: vocabId,
        status: card.status,
        interval_days: card.intervalDays,
        ease_factor: card.easeFactor,
        reps: card.reps,
        due_at: card.dueAt,
        correct_count: card.correctCount,
        wrong_count: card.wrongCount,
        updated_at: new Date().toISOString(),
      }));
      tasks.push(
        supabase
          .from('user_word_progress')
          .upsert(rows, { onConflict: 'user_id,vocab_id' }),
      );
    }

    await Promise.all(tasks);
    return true;
  } catch {
    return false;
  }
}
