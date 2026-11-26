import { describe, expect, it } from 'vitest';
import type { VocabEntry } from '../../data/types';
import type { WordProgress } from '../srs';
import { filterDictionary } from '../dictionarySearch';

const SAMPLE_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk1-001',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3],
    meaningEn: ['hello', 'hi'],
    meaningVi: 'xin chào',
    hanViet: 'NHĨ HẢO',
    radical: '亻',
    pos: ['interjection'],
    hsk: 1,
  },
  {
    id: 'hsk1-002',
    hanzi: '谢谢',
    traditional: '謝謝',
    pinyin: 'xiè xie',
    pinyinPlain: 'xie xie',
    tones: [4, 5],
    meaningEn: ['thank you', 'thanks'],
    meaningVi: 'cảm ơn',
    hanViet: 'TẠ TẠ',
    radical: '讠',
    pos: ['verb'],
    hsk: 1,
  },
  {
    id: 'hsk1-003',
    hanzi: '学习',
    traditional: '學習',
    pinyin: 'xué xí',
    pinyinPlain: 'xue xi',
    tones: [2, 2],
    meaningEn: ['to study', 'to learn'],
    meaningVi: 'học tập',
    hanViet: 'HỌC TẬP',
    radical: '子',
    pos: ['verb'],
    hsk: 1,
  },
  {
    id: 'hsk2-001',
    hanzi: '地铁',
    traditional: '地鐵',
    pinyin: 'dì tiě',
    pinyinPlain: 'di tie',
    tones: [4, 3],
    meaningEn: ['subway', 'metro'],
    meaningVi: 'tàu điện ngầm',
    hanViet: 'ĐỊA THIẾT',
    radical: '土',
    pos: ['noun'],
    hsk: 2,
  },
];

const SAMPLE_CARDS: Record<string, WordProgress> = {
  'hsk1-002': {
    status: 'learning',
    intervalDays: 1,
    easeFactor: 2.5,
    reps: 1,
    dueAt: Date.now() + 86_400_000,
    correctCount: 1,
    wrongCount: 0,
  },
  'hsk1-003': {
    status: 'mastered',
    intervalDays: 30,
    easeFactor: 2.6,
    reps: 5,
    dueAt: Date.now() + 30 * 86_400_000,
    correctCount: 5,
    wrongCount: 0,
  },
};

describe('filterDictionary', () => {
  it('returns all entries when query is empty and statusFilter is all', () => {
    const result = filterDictionary(SAMPLE_ENTRIES, '', 'all', SAMPLE_CARDS);
    expect(result).toHaveLength(4);
  });

  it('matches simplified Hanzi and traditional Hanzi', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, '你好', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, '學習', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-003',
    ]);
  });

  it('matches marked Pinyin, plain spaced Pinyin, and spaceless Pinyin case-insensitively', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, 'nǐ hǎo', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'NI HAO', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'nihao', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'xuexi', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-003',
    ]);
  });

  it('matches Hán-Việt with or without Vietnamese diacritics (including Đ/đ)', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, 'nhi hao', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'NHĨ HẢO', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'dia thiet', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk2-001',
    ]);
  });

  it('matches Vietnamese meaning with or without diacritics (including đ)', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, 'cam on', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-002',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'tau dien ngam', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk2-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'học tập', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-003',
    ]);
  });

  it('matches English glosses case-insensitively', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, 'SUBWAY', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk2-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'thank', 'all', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-002',
    ]);
  });

  it('filters by mastery status (new, learning, mastered, all)', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, '', 'new', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-001',
      'hsk2-001',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, '', 'learning', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-002',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, '', 'mastered', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-003',
    ]);
  });

  it('combines query search with status filter', () => {
    expect(filterDictionary(SAMPLE_ENTRIES, 'x', 'learning', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-002',
    ]);
    expect(filterDictionary(SAMPLE_ENTRIES, 'x', 'mastered', SAMPLE_CARDS).map((e) => e.id)).toEqual([
      'hsk1-003',
    ]);
  });
});
