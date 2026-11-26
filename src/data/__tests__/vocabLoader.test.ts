import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadHskLevel,
  loadAllHskLevels,
  getDisplayMeaning,
  clearVocabCache,
} from '../vocabLoader';
import type { HskLevel, VocabEntry } from '../types';

function makeEntry(overrides: Partial<VocabEntry> & { id: string; hanzi: string; hsk: HskLevel }): VocabEntry {
  return {
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3],
    meaningEn: ['hello', 'hi'],
    ...overrides,
  };
}

describe('vocabLoader', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearVocabCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('loadHskLevel(1) fetches /data/hsk-1.json once and caches subsequent calls', async () => {
    const hsk1Data: VocabEntry[] = [
      makeEntry({
        id: 'hsk1-001',
        hanzi: '爱',
        pinyin: 'ài',
        pinyinPlain: 'ai',
        tones: [4],
        meaningEn: ['to love', 'to be fond of'],
        meaningVi: 'yêu, thích',
        hanViet: 'ÁI',
        hsk: 1,
      }),
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => hsk1Data,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = await loadHskLevel(1);
    const second = await loadHskLevel(1);

    expect(first).toEqual(hsk1Data);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/data/hsk-1.json');
  });

  it('loadAllHskLevels() loads levels 1-7 (HSK 3.0) and concatenates them in order', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const match = url.match(/\/data\/hsk-(\d)\.json$/);
      const lvl = Number(match?.[1]) as HskLevel;
      const payload: VocabEntry[] = [
        makeEntry({ id: `hsk${lvl}-001`, hanzi: `字${lvl}`, hsk: lvl }),
      ];
      return {
        ok: true,
        status: 200,
        json: async () => payload,
      };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const all = await loadAllHskLevels();

    expect(all.map((e) => e.hsk)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(all.map((e) => e.id)).toEqual([
      'hsk1-001',
      'hsk2-001',
      'hsk3-001',
      'hsk4-001',
      'hsk5-001',
      'hsk6-001',
      'hsk7-001',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it('getDisplayMeaning(entry, "vi") returns meaningVi when present and falls back cleanly to meaningEn for HSK 3-6 compounds without meaningVi', () => {
    const hsk1WithVi = makeEntry({
      id: 'hsk1-020',
      hanzi: '东西',
      meaningEn: ['thing', 'stuff', 'person'],
      meaningVi: 'đồ đạc, đồ vật, thứ',
      hanViet: 'ĐÔNG TÂY',
      hsk: 1,
    });
    expect(getDisplayMeaning(hsk1WithVi, 'vi')).toBe('đồ đạc, đồ vật, thứ');

    const hsk3CompoundNoVi = makeEntry({
      id: 'hsk3-001',
      hanzi: '阿姨',
      meaningEn: ['maternal aunt', 'step-mother', 'childcare worker'],
      hanViet: 'A DI',
      hsk: 3,
    });
    expect(getDisplayMeaning(hsk3CompoundNoVi, 'vi')).toBe('maternal aunt; step-mother');

    const hsk4EmptyVi = makeEntry({
      id: 'hsk4-010',
      hanzi: '安排',
      meaningEn: ['to arrange', 'to plan', 'to set up'],
      meaningVi: '   ',
      hsk: 4,
    });
    expect(getDisplayMeaning(hsk4EmptyVi, 'vi')).toBe('to arrange; to plan');
  });

  it('getDisplayMeaning(entry, "en") returns up to 3 English glosses joined by "; "', () => {
    const entry = makeEntry({
      id: 'hsk2-028',
      hanzi: '告诉',
      meaningEn: ['to tell', 'to inform', 'to let know', 'extra gloss'],
      meaningVi: 'nói với, bảo, cho biết',
      hsk: 2,
    });
    expect(getDisplayMeaning(entry, 'en')).toBe('to tell; to inform; to let know');
  });

  it('rejects cleanly on failed fetch and does not poison the cache for retry', async () => {
    const recoveredData: VocabEntry[] = [
      makeEntry({ id: 'hsk2-001', hanzi: '吧', hsk: 2, meaningVi: 'nhé, đi' }),
    ];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => [],
      })
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => recoveredData,
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(loadHskLevel(2)).rejects.toThrow(/503/);
    await expect(loadHskLevel(2)).rejects.toThrow('Network offline');

    const retryResult = await loadHskLevel(2);
    expect(retryResult).toEqual(recoveredData);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Cached after successful retry
    const cachedResult = await loadHskLevel(2);
    expect(cachedResult).toBe(retryResult);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
