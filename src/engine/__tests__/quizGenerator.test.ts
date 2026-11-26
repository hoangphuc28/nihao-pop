import { describe, expect, it } from 'vitest';
import type { VocabEntry } from '../../data/types';
import { getDisplayMeaning } from '../../data/vocabLoader';
import type { WordProgress } from '../srs';
import {
  generateMatchBoard,
  generateQuizQuestions,
  type QuizKind,
} from '../quizGenerator';

function makeVocabList(count: number): VocabEntry[] {
  const baseHanzi = [
    '你好', '谢谢', '再见', '老师', '学生', '朋友',
    '中国', '北京', '喝茶', '吃饭', '苹果', '天气',
  ];
  return Array.from({ length: count }, (_, idx) => ({
    id: `hsk1-${String(idx + 1).padStart(3, '0')}`,
    hanzi: baseHanzi[idx] ?? `词${idx + 1}`,
    pinyin: `pīn yīn ${idx + 1}`,
    pinyinPlain: `pin yin ${idx + 1}`,
    tones: [1, 1],
    meaningEn: [`meaning ${idx + 1}`],
    meaningVi: `nghĩa ${idx + 1}`,
    hsk: 1,
  }));
}

function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('generateQuizQuestions', () => {
  it('returns empty array for empty entries or non-positive count', () => {
    expect(generateQuizQuestions([], {}, 10)).toEqual([]);
    expect(generateQuizQuestions(makeVocabList(5), {}, 0)).toEqual([]);
    expect(generateQuizQuestions(makeVocabList(5), {}, -3)).toEqual([]);
  });

  it('produces up to min(count, entries.length) questions with 4 unique options and valid correctIndex', () => {
    const entries = makeVocabList(12);
    const questions = generateQuizQuestions(entries, {}, 10, makeSeededRng(1));

    expect(questions).toHaveLength(10);

    const questionIds = new Set(questions.map((q) => q.entry.id));
    expect(questionIds.size).toBe(10);

    for (const q of questions) {
      expect(q.options).toHaveLength(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThan(q.options.length);
      expect(q.options[q.correctIndex].id).toBe(q.entry.id);

      const optionIds = new Set(q.options.map((o) => o.id));
      expect(optionIds.size).toBe(4);

      const optionHanzi = new Set(q.options.map((o) => o.hanzi));
      expect(optionHanzi.size).toBe(4);
    }
  });

  it('handles small entry lists (< 4 items) cleanly without duplicating options', () => {
    const entries = makeVocabList(2);
    const questions = generateQuizQuestions(entries, {}, 10, makeSeededRng(2));

    expect(questions).toHaveLength(2);
    for (const q of questions) {
      expect(q.options).toHaveLength(2);
      expect(new Set(q.options.map((o) => o.id)).size).toBe(2);
      expect(q.options[q.correctIndex].id).toBe(q.entry.id);
    }
  });

  it('prioritizes due and weak cards ahead of other entries', () => {
    const entries = makeVocabList(12);
    const past = Date.now() - 60_000;
    const future = Date.now() + 86_400_000 * 10;

    const cards: Record<string, WordProgress> = {
      // Due card
      'hsk1-011': {
        status: 'learning',
        intervalDays: 1,
        easeFactor: 2.5,
        reps: 1,
        dueAt: past,
        correctCount: 2,
        wrongCount: 0,
      },
      // Weak card (not due, but wrongCount > correctCount)
      'hsk1-012': {
        status: 'learning',
        intervalDays: 3,
        easeFactor: 2.1,
        reps: 1,
        dueAt: future,
        correctCount: 1,
        wrongCount: 3,
      },
      // Strong future card (not priority)
      'hsk1-001': {
        status: 'mastered',
        intervalDays: 30,
        easeFactor: 2.8,
        reps: 6,
        dueAt: future,
        correctCount: 10,
        wrongCount: 0,
      },
    };

    const questions = generateQuizQuestions(entries, cards, 5, makeSeededRng(7));
    expect(questions).toHaveLength(5);

    const firstTwoIds = new Set([questions[0].entry.id, questions[1].entry.id]);
    expect(firstTwoIds).toEqual(new Set(['hsk1-011', 'hsk1-012']));
  });

  it('never produces duplicate-looking meanings among options for hanzi-to-meaning questions', () => {
    const entries: VocabEntry[] = [
      {
        id: 'w1',
        hanzi: '看',
        pinyin: 'kàn',
        pinyinPlain: 'kan',
        tones: [4],
        meaningEn: ['to look'],
        meaningVi: 'xem',
        hsk: 1,
      },
      {
        id: 'w2',
        hanzi: '瞧',
        pinyin: 'qiáo',
        pinyinPlain: 'qiao',
        tones: [2],
        meaningEn: ['to look'],
        meaningVi: 'xem', // duplicate display meaning!
        hsk: 1,
      },
      {
        id: 'w3',
        hanzi: '听',
        pinyin: 'tīng',
        pinyinPlain: 'ting',
        tones: [1],
        meaningEn: ['to listen'],
        meaningVi: 'nghe',
        hsk: 1,
      },
      {
        id: 'w4',
        hanzi: '说',
        pinyin: 'shuō',
        pinyinPlain: 'shuo',
        tones: [1],
        meaningEn: ['to speak'],
        meaningVi: 'nói',
        hsk: 1,
      },
      {
        id: 'w5',
        hanzi: '读',
        pinyin: 'dú',
        pinyinPlain: 'du',
        tones: [2],
        meaningEn: ['to read'],
        meaningVi: 'đọc',
        hsk: 1,
      },
    ];

    const questions = generateQuizQuestions(entries, {}, 5, makeSeededRng(9));
    for (const q of questions) {
      if (q.kind === 'hanzi-to-meaning') {
        const viMeanings = new Set(q.options.map((o) => getDisplayMeaning(o, 'vi').toLowerCase()));
        const enMeanings = new Set(q.options.map((o) => getDisplayMeaning(o, 'en').toLowerCase()));
        expect(viMeanings.size).toBe(q.options.length);
        expect(enMeanings.size).toBe(q.options.length);
      }
    }
  });

  it('cycles/mixes question kinds across hanzi-to-meaning, meaning-to-hanzi, and pinyin-to-hanzi', () => {
    const entries = makeVocabList(9);
    const questions = generateQuizQuestions(entries, {}, 9, makeSeededRng(11));

    const kinds = new Set<QuizKind>(questions.map((q) => q.kind));
    expect(kinds).toEqual(
      new Set<QuizKind>(['hanzi-to-meaning', 'meaning-to-hanzi', 'pinyin-to-hanzi']),
    );
  });

  it('excludes homophone distractors sharing normalized pinyin in pinyin-to-hanzi questions', () => {
    const entries: VocabEntry[] = [
      {
        id: 'ta-he',
        hanzi: '他',
        pinyin: 'tā',
        pinyinPlain: 'ta',
        tones: [1],
        meaningEn: ['he'],
        meaningVi: 'anh ấy',
        hsk: 1,
      },
      {
        id: 'ta-she',
        hanzi: '她',
        pinyin: 'tā',
        pinyinPlain: 'ta',
        tones: [1],
        meaningEn: ['she'],
        meaningVi: 'cô ấy',
        hsk: 1,
      },
      {
        id: 'ta-it',
        hanzi: '它',
        pinyin: 'Tā',
        pinyinPlain: 'ta',
        tones: [1],
        meaningEn: ['it'],
        meaningVi: 'nó',
        hsk: 1,
      },
      {
        id: 'wo',
        hanzi: '我',
        pinyin: 'wǒ',
        pinyinPlain: 'wo',
        tones: [3],
        meaningEn: ['I', 'me'],
        meaningVi: 'tôi',
        hsk: 1,
      },
      {
        id: 'ni',
        hanzi: '你',
        pinyin: 'nǐ',
        pinyinPlain: 'ni',
        tones: [3],
        meaningEn: ['you'],
        meaningVi: 'bạn',
        hsk: 1,
      },
      {
        id: 'hao',
        hanzi: '好',
        pinyin: 'hǎo',
        pinyinPlain: 'hao',
        tones: [3],
        meaningEn: ['good'],
        meaningVi: 'tốt',
        hsk: 1,
      },
    ];

    let checkedPinyinQuestions = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const questions = generateQuizQuestions(entries, {}, 6, makeSeededRng(seed));
      for (const q of questions) {
        if (q.kind === 'pinyin-to-hanzi') {
          checkedPinyinQuestions++;
          const normalizedPinyins = q.options.map((o) => o.pinyin.trim().toLowerCase());
          expect(new Set(normalizedPinyins).size).toBe(q.options.length);
        }
      }
    }
    expect(checkedPinyinQuestions).toBeGreaterThan(0);
  });

  it('never mixes Vietnamese and English options when lang is vi', () => {
    const mixed: VocabEntry[] = [
      { id: 'v1', hanzi: '小心', pinyin: 'xiǎo xīn', pinyinPlain: 'xiao xin', tones: [3, 1], meaningEn: ['to be careful'], meaningVi: 'cẩn thận', hsk: 3 },
      { id: 'v2', hanzi: '机会', pinyin: 'jī huì', pinyinPlain: 'ji hui', tones: [1, 4], meaningEn: ['opportunity'], meaningVi: 'cơ hội', hsk: 3 },
      { id: 'v3', hanzi: '文化', pinyin: 'wén huà', pinyinPlain: 'wen hua', tones: [2, 4], meaningEn: ['culture'], meaningVi: 'văn hóa', hsk: 3 },
      { id: 'v4', hanzi: '学习', pinyin: 'xué xí', pinyinPlain: 'xue xi', tones: [2, 2], meaningEn: ['to study'], meaningVi: 'học tập', hsk: 3 },
      { id: 'e1', hanzi: '罕见', pinyin: 'hǎn jiàn', pinyinPlain: 'han jian', tones: [3, 4], meaningEn: ['rare'], hsk: 6 },
      { id: 'e2', hanzi: '特殊', pinyin: 'tè shū', pinyinPlain: 'te shu', tones: [4, 1], meaningEn: ['special'], hsk: 6 },
    ];

    const questions = generateQuizQuestions(mixed, {}, 10, () => 0.42, 'vi');
    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) {
      expect(q.entry.meaningVi).toBeTruthy();
      for (const opt of q.options) {
        expect(opt.meaningVi).toBeTruthy();
      }
    }

    const tiles = generateMatchBoard(mixed, 'vi', 4, () => 0.42);
    expect(tiles).toHaveLength(8);
    for (const tile of tiles) {
      expect(['v1', 'v2', 'v3', 'v4']).toContain(tile.vocabId);
    }
  });
});

describe('generateMatchBoard', () => {
  it('returns empty array for empty entries or non-positive pairCount', () => {
    expect(generateMatchBoard([], 'vi', 6)).toEqual([]);
    expect(generateMatchBoard(makeVocabList(6), 'vi', 0)).toEqual([]);
  });

  it('creates 2 shuffled tiles per pair (hanzi + meaning) up to min(pairCount, entries.length)', () => {
    const entries = makeVocabList(10);
    const tiles = generateMatchBoard(entries, 'vi', 6, makeSeededRng(21));

    expect(tiles).toHaveLength(12);

    const tileIds = new Set(tiles.map((tile) => tile.tileId));
    expect(tileIds.size).toBe(12);

    const byVocab = new Map<string, typeof tiles>();
    for (const tile of tiles) {
      const group = byVocab.get(tile.vocabId) ?? [];
      group.push(tile);
      byVocab.set(tile.vocabId, group);
    }

    expect(byVocab.size).toBe(6);

    for (const [vocabId, pair] of byVocab.entries()) {
      expect(pair).toHaveLength(2);
      const entry = entries.find((e) => e.id === vocabId)!;
      const hanziTile = pair.find((t) => t.side === 'hanzi');
      const meaningTile = pair.find((t) => t.side === 'meaning');

      expect(hanziTile).toBeDefined();
      expect(meaningTile).toBeDefined();
      expect(hanziTile!.label).toBe(entry.hanzi);
      expect(hanziTile!.sublabel).toBe(entry.pinyin);
      expect(meaningTile!.label).toBe(getDisplayMeaning(entry, 'vi'));
    }
  });

  it('ensures distinct display meanings across match board pairs', () => {
    const entries: VocabEntry[] = [
      {
        id: 'a',
        hanzi: '大',
        pinyin: 'dà',
        pinyinPlain: 'da',
        tones: [4],
        meaningEn: ['big'],
        meaningVi: 'to lớn',
        hsk: 1,
      },
      {
        id: 'b',
        hanzi: '巨',
        pinyin: 'jù',
        pinyinPlain: 'ju',
        tones: [4],
        meaningEn: ['huge'],
        meaningVi: 'to lớn', // duplicate Vietnamese meaning
        hsk: 1,
      },
      {
        id: 'c',
        hanzi: '小',
        pinyin: 'xiǎo',
        pinyinPlain: 'xiao',
        tones: [3],
        meaningEn: ['small'],
        meaningVi: 'nhỏ bé',
        hsk: 1,
      },
    ];

    const tiles = generateMatchBoard(entries, 'vi', 6, makeSeededRng(5));
    // Only 2 distinct meanings exist, so board should have 2 pairs = 4 tiles
    expect(tiles).toHaveLength(4);
    const meaningLabels = tiles
      .filter((tile) => tile.side === 'meaning')
      .map((tile) => tile.label.toLowerCase());
    expect(new Set(meaningLabels).size).toBe(2);
  });
});
