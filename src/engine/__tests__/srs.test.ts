import { describe, it, expect } from 'vitest';
import type { VocabEntry } from '../../data/types';
import {
  reviewCard,
  isDue,
  getDueVocabIds,
  splitIntoDecks,
  type WordProgress,
} from '../srs';

const DAY_MS = 86_400_000;
const TEN_MIN_MS = 10 * 60 * 1000;
const NOW = 1_700_000_000_000;

function makeEntry(id: string, hsk: 1 | 2 | 3 | 4 | 5 | 6 = 1): VocabEntry {
  return {
    id,
    hanzi: '好',
    pinyin: 'hǎo',
    pinyinPlain: 'hao',
    tones: [3],
    meaningEn: ['good'],
    hsk,
  };
}

describe('SRS Engine (SM-2)', () => {
  describe('reviewCard', () => {
    it('schedules a new card rated "again" for 10 minutes with reduced ease and learning status', () => {
      const next = reviewCard(undefined, 'again', NOW);
      expect(next).toEqual({
        status: 'learning',
        intervalDays: 0,
        easeFactor: 2.3,
        reps: 0,
        dueAt: NOW + TEN_MIN_MS,
        correctCount: 0,
        wrongCount: 1,
      });
    });

    it('clamps easeFactor to [1.3, 3.0] on repeated "again" and "easy"', () => {
      let card: WordProgress | undefined;
      for (let i = 0; i < 10; i++) {
        card = reviewCard(card, 'again', NOW + i * 1000);
      }
      expect(card?.easeFactor).toBe(1.3);
      expect(card?.wrongCount).toBe(10);
      expect(card?.reps).toBe(0);

      let easyCard: WordProgress | undefined;
      for (let i = 0; i < 10; i++) {
        easyCard = reviewCard(easyCard, 'easy', NOW + i * DAY_MS);
      }
      expect(easyCard?.easeFactor).toBe(3.0);
    });

    it('progresses "good" through reps 0 -> 1d, 1 -> 6d, 2 -> round(6 * ease) and mastered at >= 14d', () => {
      const first = reviewCard(undefined, 'good', NOW);
      expect(first.reps).toBe(1);
      expect(first.intervalDays).toBe(1);
      expect(first.easeFactor).toBe(2.5);
      expect(first.dueAt).toBe(NOW + 1 * DAY_MS);
      expect(first.status).toBe('learning');
      expect(first.correctCount).toBe(1);
      expect(first.wrongCount).toBe(0);

      const second = reviewCard(first, 'good', NOW + DAY_MS);
      expect(second.reps).toBe(2);
      expect(second.intervalDays).toBe(6);
      expect(second.dueAt).toBe(NOW + DAY_MS + 6 * DAY_MS);
      expect(second.status).toBe('learning');
      expect(second.correctCount).toBe(2);

      const third = reviewCard(second, 'good', NOW + 7 * DAY_MS);
      // round(6 * 2.5) = 15 >= 14 -> mastered
      expect(third.reps).toBe(3);
      expect(third.intervalDays).toBe(15);
      expect(third.dueAt).toBe(NOW + 7 * DAY_MS + 15 * DAY_MS);
      expect(third.status).toBe('mastered');
      expect(third.correctCount).toBe(3);
    });

    it('progresses "easy" from new card to 4d and subsequent reps with 1.3x multiplier and +0.15 ease', () => {
      const first = reviewCard(undefined, 'easy', NOW);
      expect(first.reps).toBe(1);
      expect(first.easeFactor).toBe(2.65);
      expect(first.intervalDays).toBe(4);
      expect(first.dueAt).toBe(NOW + 4 * DAY_MS);
      expect(first.status).toBe('learning');
      expect(first.correctCount).toBe(1);

      const second = reviewCard(first, 'easy', NOW + 4 * DAY_MS);
      // ease becomes min(3.0, 2.65 + 0.15) = 2.8
      // interval = max(6, round(4 * 2.8 * 1.3)) = max(6, round(14.56)) = 15 -> mastered
      expect(second.reps).toBe(2);
      expect(second.easeFactor).toBeCloseTo(2.8, 10);
      expect(second.intervalDays).toBe(15);
      expect(second.dueAt).toBe(NOW + 4 * DAY_MS + 15 * DAY_MS);
      expect(second.status).toBe('mastered');
    });

    it('enforces minimum 6 days on subsequent "easy" when interval * ease * 1.3 < 6', () => {
      const lowCard: WordProgress = {
        status: 'learning',
        intervalDays: 1,
        easeFactor: 1.3,
        reps: 1,
        dueAt: NOW,
        correctCount: 1,
        wrongCount: 2,
      };
      const next = reviewCard(lowCard, 'easy', NOW);
      // ease = 1.45, 1 * 1.45 * 1.3 = 1.885 -> clamped up to 6
      expect(next.intervalDays).toBe(6);
      expect(next.status).toBe('learning');
    });

    it('resets reps and intervalDays on "again" even for a previously mastered card', () => {
      const mastered: WordProgress = {
        status: 'mastered',
        intervalDays: 20,
        easeFactor: 2.5,
        reps: 4,
        dueAt: NOW,
        correctCount: 4,
        wrongCount: 0,
      };
      const lapsed = reviewCard(mastered, 'again', NOW);
      expect(lapsed.status).toBe('learning');
      expect(lapsed.reps).toBe(0);
      expect(lapsed.intervalDays).toBe(0);
      expect(lapsed.easeFactor).toBe(2.3);
      expect(lapsed.dueAt).toBe(NOW + TEN_MIN_MS);
      expect(lapsed.correctCount).toBe(4);
      expect(lapsed.wrongCount).toBe(1);
    });
  });

  describe('isDue', () => {
    it('returns false for undefined or status "new"', () => {
      expect(isDue(undefined, NOW)).toBe(false);
      expect(
        isDue(
          {
            status: 'new',
            intervalDays: 0,
            easeFactor: 2.5,
            reps: 0,
            dueAt: NOW - 1000,
            correctCount: 0,
            wrongCount: 0,
          },
          NOW,
        ),
      ).toBe(false);
    });

    it('returns true for studied cards whose dueAt <= now and false when dueAt > now', () => {
      const dueCard: WordProgress = {
        status: 'learning',
        intervalDays: 1,
        easeFactor: 2.5,
        reps: 1,
        dueAt: NOW,
        correctCount: 1,
        wrongCount: 0,
      };
      const futureCard: WordProgress = {
        ...dueCard,
        status: 'mastered',
        dueAt: NOW + 1,
      };
      expect(isDue(dueCard, NOW)).toBe(true);
      expect(isDue({ ...dueCard, dueAt: NOW - 5000 }, NOW)).toBe(true);
      expect(isDue(futureCard, NOW)).toBe(false);
    });
  });

  describe('getDueVocabIds', () => {
    it('scopes strictly to provided entries and sorts by dueAt ascending', () => {
      const entries = [
        makeEntry('hsk1-001', 1),
        makeEntry('hsk1-002', 1),
        makeEntry('hsk1-003', 1),
        makeEntry('hsk1-004', 1),
      ];
      const cards: Record<string, WordProgress> = {
        'hsk1-001': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: NOW - 100,
          correctCount: 1,
          wrongCount: 0,
        },
        'hsk1-002': {
          status: 'new',
          intervalDays: 0,
          easeFactor: 2.5,
          reps: 0,
          dueAt: NOW - 500,
          correctCount: 0,
          wrongCount: 0,
        },
        'hsk1-003': {
          status: 'mastered',
          intervalDays: 14,
          easeFactor: 2.5,
          reps: 3,
          dueAt: NOW - 1000,
          correctCount: 3,
          wrongCount: 0,
        },
        'hsk1-004': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: NOW + 1000,
          correctCount: 1,
          wrongCount: 0,
        },
        // From another HSK level, must NOT appear
        'hsk2-001': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: NOW - 9999,
          correctCount: 1,
          wrongCount: 0,
        },
      };

      expect(getDueVocabIds(entries, cards, NOW)).toEqual(['hsk1-003', 'hsk1-001']);
    });
  });

  describe('splitIntoDecks', () => {
    it('chunks entries into 1-based decks of deckSize (default 20)', () => {
      const entries = Array.from({ length: 45 }, (_, i) =>
        makeEntry(`hsk1-${String(i + 1).padStart(3, '0')}`),
      );
      const decks = splitIntoDecks(entries);
      expect(decks).toHaveLength(3);
      expect(decks[0].index).toBe(1);
      expect(decks[0].entries).toHaveLength(20);
      expect(decks[1].index).toBe(2);
      expect(decks[1].entries).toHaveLength(20);
      expect(decks[2].index).toBe(3);
      expect(decks[2].entries).toHaveLength(5);
      expect(decks[2].entries[0].id).toBe('hsk1-041');
    });

    it('supports custom deckSize and returns empty array for empty entries', () => {
      expect(splitIntoDecks([])).toEqual([]);
      const entries = [makeEntry('a'), makeEntry('b'), makeEntry('c')];
      const decks = splitIntoDecks(entries, 2);
      expect(decks).toEqual([
        { index: 1, entries: [entries[0], entries[1]] },
        { index: 2, entries: [entries[2]] },
      ]);
    });
  });
});
