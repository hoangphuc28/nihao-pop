import type { VocabEntry } from '../data/types';

export type SrsRating = 'again' | 'good' | 'easy';

export type WordStatus = 'new' | 'learning' | 'mastered';

export interface WordProgress {
  status: WordStatus;
  intervalDays: number;
  easeFactor: number;
  reps: number;
  dueAt: number;
  correctCount: number;
  wrongCount: number;
}

export const DAY_MS = 86_400_000;
const TEN_MIN_MS = 10 * 60 * 1000;
export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 3.0;
const MASTERED_INTERVAL_DAYS = 14;

export function clampEaseFactor(ease: number): number {
  return Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, ease));
}

function createInitialProgress(now: number): WordProgress {
  return {
    status: 'new',
    intervalDays: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    reps: 0,
    dueAt: now,
    correctCount: 0,
    wrongCount: 0,
  };
}

/**
 * Schedule the next SM-2 review state for a card given a user rating.
 */
export function reviewCard(
  card: WordProgress | undefined,
  rating: SrsRating,
  now: number = Date.now(),
): WordProgress {
  const base = card ?? createInitialProgress(now);
  const currentEase = clampEaseFactor(base.easeFactor);

  if (rating === 'again') {
    return {
      status: 'learning',
      intervalDays: 0,
      easeFactor: clampEaseFactor(currentEase - 0.2),
      reps: 0,
      dueAt: now + TEN_MIN_MS,
      correctCount: base.correctCount,
      wrongCount: base.wrongCount + 1,
    };
  }

  if (rating === 'good') {
    const nextReps = base.reps + 1;
    const nextInterval =
      base.reps === 0
        ? 1
        : base.reps === 1
          ? 6
          : Math.round(base.intervalDays * currentEase);

    return {
      status: nextInterval >= MASTERED_INTERVAL_DAYS ? 'mastered' : 'learning',
      intervalDays: nextInterval,
      easeFactor: currentEase,
      reps: nextReps,
      dueAt: now + nextInterval * DAY_MS,
      correctCount: base.correctCount + 1,
      wrongCount: base.wrongCount,
    };
  }

  // rating === 'easy'
  const nextEase = clampEaseFactor(currentEase + 0.15);
  const nextReps = base.reps + 1;
  const nextInterval =
    base.reps === 0
      ? 4
      : Math.max(6, Math.round(base.intervalDays * nextEase * 1.3));

  return {
    status: nextInterval >= MASTERED_INTERVAL_DAYS ? 'mastered' : 'learning',
    intervalDays: nextInterval,
    easeFactor: nextEase,
    reps: nextReps,
    dueAt: now + nextInterval * DAY_MS,
    correctCount: base.correctCount + 1,
    wrongCount: base.wrongCount,
  };
}

/**
 * A card is due only if it has already been studied (status !== 'new') and its dueAt <= now.
 */
export function isDue(card: WordProgress | undefined, now: number = Date.now()): boolean {
  return card !== undefined && card.status !== 'new' && card.dueAt <= now;
}

/**
 * Return due vocab IDs scoped strictly to `entries`, ordered by dueAt ascending.
 */
export function getDueVocabIds(
  entries: VocabEntry[],
  cards: Record<string, WordProgress>,
  now: number = Date.now(),
): string[] {
  return entries
    .filter((entry) => isDue(cards[entry.id], now))
    .sort((a, b) => cards[a.id].dueAt - cards[b.id].dueAt)
    .map((entry) => entry.id);
}

/**
 * Split vocabulary entries into 1-based decks of `deckSize` items.
 */
export function splitIntoDecks(
  entries: VocabEntry[],
  deckSize: number = 20,
): Array<{ index: number; entries: VocabEntry[] }> {
  const safeSize = Math.max(1, Math.floor(deckSize));
  const decks: Array<{ index: number; entries: VocabEntry[] }> = [];

  for (let offset = 0; offset < entries.length; offset += safeSize) {
    decks.push({
      index: decks.length + 1,
      entries: entries.slice(offset, offset + safeSize),
    });
  }

  return decks;
}
