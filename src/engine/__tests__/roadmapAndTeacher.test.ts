import { describe, expect, it } from 'vitest';
import { buildLast14DaysActivity, computeRoadmapSummary } from '../roadmap';
import { createDefaultProgress } from '../../storage/progressStore';
import { mergeProgressStates } from '../../storage/cloudSync';
import {
  createNewDeck,
  deckToVocabEntries,
  extractTonesFromMarkedPinyin,
  parseBulkCsvLines,
} from '../../storage/teacherStore';

describe('roadmap engine', () => {
  it('computes HSK 3.0 remaining words and estimated days cleanly', () => {
    const progress = createDefaultProgress();
    progress.roadmap = { targetHsk: 1, dailyNewWords: 20, targetDate: null };
    progress.cards['hsk1-0001'] = {
      status: 'mastered',
      intervalDays: 30,
      easeFactor: 2.5,
      reps: 5,
      dueAt: Date.now() + 86_400_000,
      correctCount: 5,
      wrongCount: 0,
    };

    const summary = computeRoadmapSummary(progress, Date.UTC(2026, 10, 26));
    expect(summary.targetTotalWords).toBe(506);
    expect(summary.totalMastered).toBe(1);
    expect(summary.remainingWords).toBe(505);
    expect(summary.estimatedDays).toBe(Math.ceil(505 / 20));
    expect(summary.levels).toHaveLength(7);
  });

  it('builds a 14-day activity series filling missing days with zero', () => {
    const days = buildLast14DaysActivity(
      { '2026-11-26': { date: '2026-11-26', reviewed: 15, correct: 14, xp: 140 } },
      new Date(2026, 10, 26, 12, 0, 0).getTime(),
    );
    expect(days).toHaveLength(14);
    expect(days[13].date).toBe('2026-11-26');
    expect(days[13].reviewed).toBe(15);
    expect(days[0].reviewed).toBe(0);
  });
});

describe('teacherStore helpers', () => {
  it('extracts tone numbers from marked and numeric pinyin', () => {
    expect(extractTonesFromMarkedPinyin('nǐ hǎo')).toEqual([3, 3]);
    expect(extractTonesFromMarkedPinyin('xiǎo xīn')).toEqual([3, 1]);
    expect(extractTonesFromMarkedPinyin('mā ma')).toEqual([1, 5]);
    expect(extractTonesFromMarkedPinyin('zhong1 guo2')).toEqual([1, 2]);
  });

  it('parses bulk CSV lines and converts a deck into VocabEntry[]', () => {
    const items = parseBulkCsvLines(
      '你好, nǐ hǎo, xin chào\n小心, xiǎo xīn, cẩn thận, 你要小心, Bạn phải cẩn thận',
    );
    expect(items).toHaveLength(2);
    expect(items[0].hanzi).toBe('你好');
    expect(items[0].tones).toEqual([3, 3]);
    expect(items[1].exampleZh).toBe('你要小心');

    const deck = createNewDeck('Bài 1');
    deck.items = items;
    const entries = deckToVocabEntries(deck);
    expect(entries).toHaveLength(2);
    expect(entries[0].pinyinPlain).toBe('ni hao');
    expect(entries[1].meaningVi).toBe('cẩn thận');
  });
});

describe('cloudSync mergeProgressStates', () => {
  it('merges local guest progress with remote cloud progress without data loss', () => {
    const local = createDefaultProgress();
    local.dailyStreak = 4;
    local.totalXp = 220;
    local.cards['hsk1-0001'] = {
      status: 'mastered',
      intervalDays: 20,
      easeFactor: 2.6,
      reps: 4,
      dueAt: 1000,
      correctCount: 4,
      wrongCount: 0,
    };

    const merged = mergeProgressStates(local, {
      dailyStreak: 2,
      totalXp: 350,
      cards: {
        'hsk1-0002': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: 2000,
          correctCount: 1,
          wrongCount: 0,
        },
      },
    });

    expect(merged.dailyStreak).toBe(4);
    expect(merged.totalXp).toBe(350);
    expect(Object.keys(merged.cards)).toEqual(expect.arrayContaining(['hsk1-0001', 'hsk1-0002']));
  });
});
