import type { VocabEntry } from '../data/types';
import type { WordProgress, WordStatus } from './srs';

export type DictionaryStatusFilter = 'all' | WordStatus;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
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

    const normPinyin = normalizeText(entry.pinyin);
    if (normPinyin.includes(normalizedQuery)) {
      return true;
    }

    const normPlain = normalizeText(entry.pinyinPlain);
    if (normPlain.includes(normalizedQuery)) {
      return true;
    }

    if (compactQuery) {
      if (normPlain.replace(/\s+/g, '').includes(compactQuery)) {
        return true;
      }
      if (normPinyin.replace(/\s+/g, '').includes(compactQuery)) {
        return true;
      }
    }

    if (entry.hanViet && normalizeText(entry.hanViet).includes(normalizedQuery)) {
      return true;
    }

    if (entry.meaningVi && normalizeText(entry.meaningVi).includes(normalizedQuery)) {
      return true;
    }

    for (const gloss of entry.meaningEn) {
      if (normalizeText(gloss).includes(normalizedQuery)) {
        return true;
      }
    }

    return false;
  });
}
