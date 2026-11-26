import { describe, expect, it } from 'vitest';
import type { VocabEntry } from '../../data/types';
import {
  generateListeningQuestions,
  generateToneQuestions,
  isToneTrainerEligible,
} from '../toneFilter';

function makeEntry(overrides: Partial<VocabEntry> & Pick<VocabEntry, 'id' | 'hanzi' | 'tones'>): VocabEntry {
  return {
    pinyin: 'test',
    pinyinPlain: 'test',
    meaningEn: ['meaning'],
    meaningVi: 'nghĩa',
    hsk: 1,
    ...overrides,
  };
}

describe('isToneTrainerEligible (Review Focus #3)', () => {
  it('accepts valid 1-syllable and 2-syllable words with tones in 1..4', () => {
    expect(isToneTrainerEligible(makeEntry({ id: '1', hanzi: '好', tones: [3] }))).toBe(true);
    expect(isToneTrainerEligible(makeEntry({ id: '2', hanzi: '老师', tones: [3, 1] }))).toBe(true);
    expect(isToneTrainerEligible(makeEntry({ id: '3', hanzi: '中国', tones: [1, 2] }))).toBe(true);
    expect(isToneTrainerEligible(makeEntry({ id: '4', hanzi: '再见', tones: [4, 4] }))).toBe(true);
  });

  it('allows single-syllable 不 and 一 (no multi-syllable sandhi)', () => {
    expect(isToneTrainerEligible(makeEntry({ id: 'b1', hanzi: '不', tones: [4] }))).toBe(true);
    expect(isToneTrainerEligible(makeEntry({ id: 'y1', hanzi: '一', tones: [1] }))).toBe(true);
  });

  it('excludes words with 0 or 3+ syllables', () => {
    expect(isToneTrainerEligible(makeEntry({ id: '0', hanzi: '', tones: [] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: '3s', hanzi: '对不起', tones: [4, 4, 3] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: '4s', hanzi: '没关系啊', tones: [2, 1, 4, 1] }))).toBe(false);
  });

  it('excludes words containing neutral tone 5 (e.g., 妈妈 [1, 5], 谢谢 [4, 5])', () => {
    expect(isToneTrainerEligible(makeEntry({ id: 'm1', hanzi: '妈妈', tones: [1, 5] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'x1', hanzi: '谢谢', tones: [4, 5] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'd1', hanzi: '的', tones: [5] }))).toBe(false);
  });

  it('excludes 3+3 tone sandhi pairs (e.g., 你好 [3, 3])', () => {
    expect(isToneTrainerEligible(makeEntry({ id: 'nh', hanzi: '你好', tones: [3, 3] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'ky', hanzi: '可以', tones: [3, 3] }))).toBe(false);
  });

  it('excludes 2-syllable words containing 不 or 一 (sandhi)', () => {
    expect(isToneTrainerEligible(makeEntry({ id: 'bd', hanzi: '不对', tones: [4, 4] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'bk', hanzi: '不客', tones: [4, 4] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'yg', hanzi: '一个', tones: [1, 4] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'yq', hanzi: '一起', tones: [1, 3] }))).toBe(false);
    expect(isToneTrainerEligible(makeEntry({ id: 'dy', hanzi: '第一', tones: [4, 1] }))).toBe(false);
  });
});

describe('generateToneQuestions', () => {
  const pool: VocabEntry[] = [
    makeEntry({ id: 'ok-1', hanzi: '老师', tones: [3, 1] }),
    makeEntry({ id: 'bad-sandhi', hanzi: '你好', tones: [3, 3] }),
    makeEntry({ id: 'bad-neutral', hanzi: '妈妈', tones: [1, 5] }),
    makeEntry({ id: 'bad-bu', hanzi: '不对', tones: [4, 4] }),
    makeEntry({ id: 'bad-yi', hanzi: '一个', tones: [1, 4] }),
    makeEntry({ id: 'ok-2', hanzi: '中国', tones: [1, 2] }),
    makeEntry({ id: 'ok-3', hanzi: '学习', tones: [2, 2] }),
    makeEntry({ id: 'bad-3syl', hanzi: '打电话', tones: [3, 4, 4] }),
  ];

  it('returns only eligible words up to requested count', () => {
    const questions = generateToneQuestions(pool, 2, () => 0.5);
    expect(questions).toHaveLength(2);
    for (const entry of questions) {
      expect(isToneTrainerEligible(entry)).toBe(true);
    }
  });

  it('caps at available eligible entries when count exceeds pool size', () => {
    const questions = generateToneQuestions(pool, 10, () => 0.25);
    expect(questions).toHaveLength(3);
    expect(new Set(questions.map((q) => q.id))).toEqual(new Set(['ok-1', 'ok-2', 'ok-3']));
  });

  it('returns empty array when no entries are eligible', () => {
    const ineligible = [
      makeEntry({ id: 'bad-1', hanzi: '你好', tones: [3, 3] }),
      makeEntry({ id: 'bad-2', hanzi: '妈妈', tones: [1, 5] }),
    ];
    expect(generateToneQuestions(ineligible, 5)).toEqual([]);
  });
});

describe('generateListeningQuestions', () => {
  const entries: VocabEntry[] = [
    makeEntry({ id: 'e1', hanzi: '你好', tones: [3, 3] }),
    makeEntry({ id: 'e2', hanzi: '谢谢', tones: [4, 5] }),
    makeEntry({ id: 'e3', hanzi: '再见', tones: [4, 4] }),
    makeEntry({ id: 'e4', hanzi: '老师', tones: [3, 1] }),
    makeEntry({ id: 'e5', hanzi: '学生', tones: [2, 1] }),
  ];

  it('generates listening questions with 4 unique options and accurate correctIndex', () => {
    const questions = generateListeningQuestions(entries, 4, () => 0.42);
    expect(questions).toHaveLength(4);
    for (const q of questions) {
      expect(q.options).toHaveLength(4);
      expect(q.options[q.correctIndex]).toEqual(q.entry);
      const uniqueIds = new Set(q.options.map((o) => o.id));
      expect(uniqueIds.size).toBe(4);
    }
  });

  it('works cleanly with fewer than 4 entries', () => {
    const small = entries.slice(0, 2);
    const questions = generateListeningQuestions(small, 5, () => 0.1);
    expect(questions).toHaveLength(2);
    for (const q of questions) {
      expect(q.options).toHaveLength(2);
      expect(q.options[q.correctIndex]).toEqual(q.entry);
    }
  });

  it('excludes homophone distractors when distinct-pinyin candidates exist', () => {
    const homophonePool: VocabEntry[] = [
      makeEntry({ id: 'ta-m', hanzi: '他', pinyin: 'tā', pinyinPlain: 'ta', tones: [1] }),
      makeEntry({ id: 'ta-f', hanzi: '她', pinyin: 'tā', pinyinPlain: 'ta', tones: [1] }),
      makeEntry({ id: 'ta-n', hanzi: '它', pinyin: 'TĀ ', pinyinPlain: 'ta', tones: [1] }),
      makeEntry({ id: 'ni', hanzi: '你', pinyin: 'nǐ', pinyinPlain: 'ni', tones: [3] }),
      makeEntry({ id: 'wo', hanzi: '我', pinyin: 'wǒ', pinyinPlain: 'wo', tones: [3] }),
      makeEntry({ id: 'hao', hanzi: '好', pinyin: 'hǎo', pinyinPlain: 'hao', tones: [3] }),
    ];

    const questions = generateListeningQuestions(homophonePool, homophonePool.length, () => 0.3);
    const taQuestions = questions.filter((q) => q.entry.pinyin.trim().toLowerCase() === 'tā');
    expect(taQuestions.length).toBeGreaterThan(0);

    for (const q of taQuestions) {
      expect(q.options).toHaveLength(4);
      const optionPinyins = q.options.map((opt) => opt.pinyin.trim().toLowerCase());
      expect(new Set(optionPinyins).size).toBe(4);
      const homophoneDistractors = q.options.filter(
        (opt) => opt.id !== q.entry.id && opt.pinyin.trim().toLowerCase() === 'tā',
      );
      expect(homophoneDistractors).toHaveLength(0);
    }
  });

  it('returns empty array for empty entries', () => {
    expect(generateListeningQuestions([], 5)).toEqual([]);
  });
});
