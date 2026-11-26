import type { VocabEntry } from '../data/types';
import type { WordProgress, WordStatus } from './srs';

export type DictionaryStatusFilter = 'all' | WordStatus;

interface NormalizedEntry {
  normPinyin: string;
  compactPinyin: string;
  normPlain: string;
  compactPlain: string;
  normHanViet: string | null;
  normMeaningVi: string | null;
  normMeaningEn: string[];
}

const normalizedCache = new WeakMap<VocabEntry, NormalizedEntry>();

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

function getNormalizedEntry(entry: VocabEntry): NormalizedEntry {
  const cached = normalizedCache.get(entry);
  if (cached) {
    return cached;
  }

  const normPinyin = normalizeText(entry.pinyin);
  const normPlain = normalizeText(entry.pinyinPlain);
  const normalized: NormalizedEntry = {
    normPinyin,
    compactPinyin: normPinyin.replace(/\s+/g, ''),
    normPlain,
    compactPlain: normPlain.replace(/\s+/g, ''),
    normHanViet: entry.hanViet ? normalizeText(entry.hanViet) : null,
    normMeaningVi: entry.meaningVi ? normalizeText(entry.meaningVi) : null,
    normMeaningEn: entry.meaningEn.map(normalizeText),
  };

  normalizedCache.set(entry, normalized);
  return normalized;
}

function getEntryStatus(
  entryId: string,
  cards: Record<string, WordProgress>,
): WordStatus {
  const card = cards[entryId];
  return card ? card.status : 'new';
}

/**
 * Filter HSK vocabulary entries by case-insensitive, diacritic-insensitive search
 * across Hanzi, traditional, marked/plain/spaceless Pinyin, Hán-Việt, Vietnamese,
 * and English meanings, plus SRS mastery status.
 */
export function filterDictionary(
  entries: VocabEntry[],
  query: string,
  statusFilter: DictionaryStatusFilter,
  cards: Record<string, WordProgress>,
): VocabEntry[] {
  const rawQuery = query.trim();
  const normalizedQuery = normalizeText(rawQuery);
  const compactQuery = normalizedQuery.replace(/\s+/g, '');

  return entries.filter((entry) => {
    if (statusFilter !== 'all') {
      const status = getEntryStatus(entry.id, cards);
      if (status !== statusFilter) {
        return false;
      }
    }

    if (!normalizedQuery) {
      return true;
    }

    if (entry.hanzi.includes(rawQuery)) {
      return true;
    }

    if (entry.traditional && entry.traditional.includes(rawQuery)) {
      return true;
    }

    const norm = getNormalizedEntry(entry);

    if (norm.normPinyin.includes(normalizedQuery)) {
      return true;
    }

    if (norm.normPlain.includes(normalizedQuery)) {
      return true;
    }

    if (compactQuery) {
      if (norm.compactPlain.includes(compactQuery)) {
        return true;
      }
      if (norm.compactPinyin.includes(compactQuery)) {
        return true;
      }
    }

    if (norm.normHanViet && norm.normHanViet.includes(normalizedQuery)) {
      return true;
    }

    if (norm.normMeaningVi && norm.normMeaningVi.includes(normalizedQuery)) {
      return true;
    }

    for (const gloss of norm.normMeaningEn) {
      if (gloss.includes(normalizedQuery)) {
        return true;
      }
    }

    return false;
  });
}
