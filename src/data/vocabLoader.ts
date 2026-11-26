import type { HskLevel, Lang, VocabEntry } from './types';

const HSK_LEVELS: readonly HskLevel[] = [1, 2, 3, 4, 5, 6];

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

  const request = (async () => {
    const res = await fetch(`/data/hsk-${level}.json`);
    if (!res.ok) {
      throw new Error(`Failed to load HSK ${level} vocabulary (HTTP ${res.status})`);
    }
    const data = (await res.json()) as VocabEntry[];
    levelCache.set(level, data);
    return data;
  })();

  inflightCache.set(level, request);

  try {
    return await request;
  } finally {
    inflightCache.delete(level);
  }
}

export async function loadAllHskLevels(): Promise<VocabEntry[]> {
  const batches = await Promise.all(HSK_LEVELS.map((lvl) => loadHskLevel(lvl)));
  return batches.flat();
}

export function getDisplayMeaning(entry: VocabEntry, lang: Lang): string {
  if (lang === 'vi') {
    const vi = entry.meaningVi?.trim();
    if (vi) {
      return vi;
    }
    const fallback = entry.meaningEn.slice(0, 2).join('; ').trim();
    return fallback || entry.hanzi;
  }

  const en = entry.meaningEn.slice(0, 3).join('; ').trim();
  return en || entry.hanzi;
}

export function clearVocabCache(): void {
  levelCache.clear();
  inflightCache.clear();
}
