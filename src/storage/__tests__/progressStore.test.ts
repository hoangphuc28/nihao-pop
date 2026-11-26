import { describe, it, expect, beforeEach } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultProgress,
  loadProgress,
  saveProgress,
  recordSrsReview,
  recordPracticeActivity,
  toggleMastered,
  updatePreferences,
} from '../progressStore';

const DAY_MS = 86_400_000;

function localNoon(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
}

describe('progressStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates clean default progress state', () => {
    const state = createDefaultProgress();
    expect(state.cards).toEqual({});
    expect(state.dailyStreak).toBe(0);
    expect(state.lastStudiedDate).toBeNull();
    expect(state.todayReviewed).toBe(0);
    expect(state.totalXp).toBe(0);
    expect(state.preferences).toEqual({
      lang: 'vi',
      sfxEnabled: true,
      autoPlayTts: true,
      showPinyin: true,
      toneColors: true,
      activeHskLevel: 1,
      dailyGoal: 20,
    });
  });

  it('saves and loads valid progress state via localStorage', () => {
    const day1 = localNoon(2026, 5, 10);
    let state = createDefaultProgress();
    state = recordSrsReview(state, 'hsk1-001', 'good', day1);
    saveProgress(state);

    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();

    const loaded = loadProgress();
    expect(loaded).toEqual(state);
  });

  describe('resilient loadProgress (corrupted or malformed storage)', () => {
    it('returns default progress when localStorage is empty or contains invalid JSON', () => {
      expect(loadProgress()).toEqual(createDefaultProgress());

      localStorage.setItem(STORAGE_KEY, '{not valid json');
      expect(loadProgress()).toEqual(createDefaultProgress());

      localStorage.setItem(STORAGE_KEY, '');
      expect(loadProgress()).toEqual(createDefaultProgress());
    });

    it('returns default progress when JSON parses to non-object primitives or arrays', () => {
      for (const bad of ['null', '42', '"hello"', 'true', '[1, 2, 3]']) {
        localStorage.setItem(STORAGE_KEY, bad);
        expect(loadProgress()).toEqual(createDefaultProgress());
      }
    });

    it('safely merges partial objects and sanitizes malformed fields and card entries', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          totalXp: 120,
          dailyStreak: 'broken',
          todayReviewed: -5,
          lastStudiedDate: 12345,
          cards: {
            'hsk1-001': {
              status: 'learning',
              intervalDays: 1,
              easeFactor: 2.5,
              reps: 1,
              dueAt: 1000,
              correctCount: 1,
              wrongCount: 0,
            },
            'bad-card-null': null,
            'bad-card-str': 'oops',
            'partial-card': {
              status: 'weird',
              intervalDays: 'NaN',
              easeFactor: 99,
              reps: -1,
              dueAt: 500,
            },
          },
          preferences: {
            lang: 'en',
            activeHskLevel: 3,
            dailyGoal: -10,
            toneColors: 'yes',
          },
        }),
      );

      const loaded = loadProgress();
      expect(loaded.totalXp).toBe(120);
      expect(loaded.dailyStreak).toBe(0);
      expect(loaded.todayReviewed).toBe(0);
      expect(loaded.lastStudiedDate).toBeNull();

      expect(loaded.cards['hsk1-001']).toEqual({
        status: 'learning',
        intervalDays: 1,
        easeFactor: 2.5,
        reps: 1,
        dueAt: 1000,
        correctCount: 1,
        wrongCount: 0,
      });
      expect(loaded.cards['bad-card-null']).toBeUndefined();
      expect(loaded.cards['bad-card-str']).toBeUndefined();
      expect(loaded.cards['partial-card']).toEqual({
        status: 'learning',
        intervalDays: 0,
        easeFactor: 3.0,
        reps: 0,
        dueAt: 500,
        correctCount: 0,
        wrongCount: 0,
      });

      expect(loaded.preferences).toEqual({
        lang: 'en',
        sfxEnabled: true,
        autoPlayTts: true,
        showPinyin: true,
        toneColors: true,
        activeHskLevel: 3,
        dailyGoal: 20,
      });
    });
  });

  describe('recordSrsReview & streak tracking', () => {
    it('awards XP (again: 2, good: 10, easy: 15) and updates local YYYY-MM-DD streak across days', () => {
      const day1 = localNoon(2026, 5, 10);
      const day2 = localNoon(2026, 5, 11);
      const day4 = localNoon(2026, 5, 13);

      let state = createDefaultProgress();
      state = recordSrsReview(state, 'hsk1-001', 'again', day1);
      expect(state.totalXp).toBe(2);
      expect(state.dailyStreak).toBe(1);
      expect(state.todayReviewed).toBe(1);
      expect(state.lastStudiedDate).toBe('2026-05-10');

      // Same day second review
      state = recordSrsReview(state, 'hsk1-002', 'good', day1 + 60_000);
      expect(state.totalXp).toBe(12);
      expect(state.dailyStreak).toBe(1);
      expect(state.todayReviewed).toBe(2);

      // Consecutive day
      state = recordSrsReview(state, 'hsk1-003', 'easy', day2);
      expect(state.totalXp).toBe(27);
      expect(state.dailyStreak).toBe(2);
      expect(state.todayReviewed).toBe(1);
      expect(state.lastStudiedDate).toBe('2026-05-11');

      // Skipped day 3 -> resets streak to 1
      state = recordSrsReview(state, 'hsk1-001', 'good', day4);
      expect(state.totalXp).toBe(37);
      expect(state.dailyStreak).toBe(1);
      expect(state.todayReviewed).toBe(1);
      expect(state.lastStudiedDate).toBe('2026-05-13');
    });
  });

  describe('recordPracticeActivity (cross-mode progress rule)', () => {
    it('promotes unstudied/new word to learning with dueAt = now and awards default XP', () => {
      const now = localNoon(2026, 5, 10);
      let state = createDefaultProgress();

      state = recordPracticeActivity(state, 'hsk1-001', true, undefined, now);
      expect(state.totalXp).toBe(10);
      expect(state.todayReviewed).toBe(1);
      expect(state.dailyStreak).toBe(1);
      expect(state.cards['hsk1-001']).toEqual({
        status: 'learning',
        intervalDays: 0,
        easeFactor: 2.5,
        reps: 0,
        dueAt: now,
        correctCount: 1,
        wrongCount: 0,
      });

      // Wrong answer on a new card gives 2 XP by default
      state = recordPracticeActivity(state, 'hsk1-002', false, undefined, now);
      expect(state.totalXp).toBe(12);
      expect(state.cards['hsk1-002']).toEqual({
        status: 'learning',
        intervalDays: 0,
        easeFactor: 2.5,
        reps: 0,
        dueAt: now,
        correctCount: 0,
        wrongCount: 1,
      });
    });

    it('preserves dueAt, intervalDays, easeFactor, and reps for existing learning/mastered SRS cards', () => {
      const day1 = localNoon(2026, 5, 10);
      const day2 = localNoon(2026, 5, 11);

      let state = createDefaultProgress();
      // Build an active SRS card via review
      state = recordSrsReview(state, 'hsk1-001', 'good', day1);
      state = recordSrsReview(state, 'hsk1-001', 'good', day1 + DAY_MS);
      state = recordSrsReview(state, 'hsk1-001', 'good', day1 + 7 * DAY_MS);

      const srsSnapshot = { ...state.cards['hsk1-001'] };
      expect(srsSnapshot.status).toBe('mastered');
      expect(srsSnapshot.intervalDays).toBe(15);
      expect(srsSnapshot.reps).toBe(3);

      // Practice activity (quiz/tones/writing) MUST NOT overwrite SRS schedule
      const afterPractice = recordPracticeActivity(
        state,
        'hsk1-001',
        false,
        5,
        day2,
      );

      expect(afterPractice.totalXp).toBe(state.totalXp + 5);
      expect(afterPractice.cards['hsk1-001']).toEqual({
        ...srsSnapshot,
        wrongCount: srsSnapshot.wrongCount + 1,
      });
    });
  });

  describe('toggleMastered', () => {
    it('toggles unstudied/learning card to mastered (30d) and back to learning (1d, due now)', () => {
      const now = localNoon(2026, 5, 10);
      let state = createDefaultProgress();

      // Unstudied -> mastered
      state = toggleMastered(state, 'hsk1-001', now);
      expect(state.cards['hsk1-001']).toEqual({
        status: 'mastered',
        intervalDays: 30,
        easeFactor: 2.5,
        reps: 0,
        dueAt: now + 30 * DAY_MS,
        correctCount: 0,
        wrongCount: 0,
      });

      // Mastered -> learning
      const later = now + DAY_MS;
      state = toggleMastered(state, 'hsk1-001', later);
      expect(state.cards['hsk1-001']).toEqual({
        status: 'learning',
        intervalDays: 1,
        easeFactor: 2.5,
        reps: 0,
        dueAt: later,
        correctCount: 0,
        wrongCount: 0,
      });

      // Preserves prev intervalDays when > 30
      state = {
        ...state,
        cards: {
          ...state.cards,
          'hsk1-002': {
            status: 'learning',
            intervalDays: 45,
            easeFactor: 2.6,
            reps: 5,
            dueAt: now,
            correctCount: 5,
            wrongCount: 0,
          },
        },
      };
      state = toggleMastered(state, 'hsk1-002', now);
      expect(state.cards['hsk1-002'].status).toBe('mastered');
      expect(state.cards['hsk1-002'].intervalDays).toBe(45);
      expect(state.cards['hsk1-002'].dueAt).toBe(now + 30 * DAY_MS);
    });
  });

  describe('updatePreferences', () => {
    it('updates partial preferences immutably', () => {
      const initial = createDefaultProgress();
      const updated = updatePreferences(initial, {
        lang: 'en',
        activeHskLevel: 4,
        toneColors: false,
      });

      expect(updated.preferences).toEqual({
        lang: 'en',
        sfxEnabled: true,
        autoPlayTts: true,
        showPinyin: true,
        toneColors: false,
        activeHskLevel: 4,
        dailyGoal: 20,
      });
      // Original not mutated
      expect(initial.preferences.lang).toBe('vi');
      expect(initial.preferences.activeHskLevel).toBe(1);
    });
  });
});
