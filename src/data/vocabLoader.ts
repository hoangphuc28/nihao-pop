import type { HskLevel, Lang, VocabEntry } from './types';

export const ALL_HSK_LEVELS: readonly HskLevel[] = [1, 2, 3, 4, 5, 6, 7];

export function formatHskLabel(level: HskLevel): string {
  return level === 7 ? 'HSK 7–9' : `HSK ${level}`;
}

export function hasMeaningForLang(entry: VocabEntry, lang: Lang): boolean {
  if (lang === 'vi') {
    return Boolean(entry.meaningVi && entry.meaningVi.trim().length > 0);
  }
  return Array.isArray(entry.meaningEn) && entry.meaningEn.some((m) => m.trim().length > 0);
}

const levelCache = new Map<HskLevel, VocabEntry[]>();
const inflightCache = new Map<HskLevel, Promise<VocabEntry[]>>();

export async function loadHskLevel(level: HskLevel): Promise<VocabEntry[]> {
  const cached = levelCache.get(level);
  if (cached) {
    return cached;
  }

  const inflight = inflightCache.get(level);
  if (inflight) {
    return inflight;
  }

  let request!: Promise<VocabEntry[]>;
  request = (async () => {
    const res = await fetch(`/data/hsk-${level}.json`);
    if (!res.ok) {
      throw new Error(`Failed to load HSK level ${level}: HTTP ${res.status}`);
    }
    const data = (await res.json()) as VocabEntry[];
    if (inflightCache.get(level) === request) {
      levelCache.set(level, data);
    }
    return data;
  })().finally(() => {
    if (inflightCache.get(level) === request) {
      inflightCache.delete(level);
    }
  });

  inflightCache.set(level, request);
  return request;
}

export async function loadAllHskLevels(): Promise<VocabEntry[]> {
  const chunks = await Promise.all(ALL_HSK_LEVELS.map((lvl) => loadHskLevel(lvl)));
  return chunks.flat();
}

export function getDisplayMeaning(entry: VocabEntry, lang: Lang): string {
  if (lang === 'vi') {
    const vi = entry.meaningVi?.trim();
    if (vi) {
      return vi;
    }
    const enFallback = (entry.meaningEn ?? [])
      .map((m) => m.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join('; ');
    return enFallback || entry.hanzi;
  }

  const en = (entry.meaningEn ?? [])
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join('; ');
  return en || entry.meaningVi?.trim() || entry.hanzi;
}

export function clearVocabCache(): void {
  levelCache.clear();
  inflightCache.clear();
}
