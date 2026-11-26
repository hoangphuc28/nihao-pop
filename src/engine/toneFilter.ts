import type { VocabEntry } from '../data/types';

export interface ListeningQuestion {
  entry: VocabEntry;
  options: VocabEntry[];
  correctIndex: number;
}

const VALID_TONES = new Set([1, 2, 3, 4]);

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Determines whether a vocabulary entry is unambiguous for the 4-Tone Trainer:
 * - Must be 1 or 2 syllables
 * - Every syllable must have a tone in {1, 2, 3, 4} (no neutral Tone 5)
 * - Excludes 3+3 tone sandhi (e.g., 你好)
 * - Excludes 2-syllable words containing 不 or 一 (tone sandhi, e.g., 不对, 一个)
 */
export function isToneTrainerEligible(entry: VocabEntry): boolean {
  const { tones, hanzi } = entry;
  if (tones.length !== 1 && tones.length !== 2) {
    return false;
  }

  for (const tone of tones) {
    if (!VALID_TONES.has(tone)) {
      return false;
    }
  }

  if (tones.length === 2 && tones[0] === 3 && tones[1] === 3) {
    return false;
  }

  if (tones.length === 2 && (hanzi.includes('不') || hanzi.includes('一'))) {
    return false;
  }

  return true;
}

export function generateToneQuestions(
  entries: VocabEntry[],
  count = 10,
  rng: () => number = Math.random,
): VocabEntry[] {
  if (count <= 0 || entries.length === 0) {
    return [];
  }

  const eligible = entries.filter(isToneTrainerEligible);
  if (eligible.length === 0) {
    return [];
  }

  return shuffle(eligible, rng).slice(0, Math.min(count, eligible.length));
}

export function generateListeningQuestions(
  entries: VocabEntry[],
  count = 10,
  rng: () => number = Math.random,
): ListeningQuestion[] {
  if (count <= 0 || entries.length === 0) {
    return [];
  }

  const targets = shuffle(entries, rng).slice(0, Math.min(count, entries.length));

  return targets.map((entry) => {
    const distractorPool = entries.filter(
      (candidate) => candidate.id !== entry.id && candidate.hanzi !== entry.hanzi,
    );
    const shuffledPool = shuffle(distractorPool, rng);

    const usedPinyins = new Set<string>([entry.pinyin.trim().toLowerCase()]);
    const distractors: VocabEntry[] = [];
    const fallbackPool: VocabEntry[] = [];

    for (const candidate of shuffledPool) {
      if (distractors.length >= 3) {
        break;
      }
      const normPinyin = candidate.pinyin.trim().toLowerCase();
      if (!usedPinyins.has(normPinyin)) {
        usedPinyins.add(normPinyin);
        distractors.push(candidate);
      } else {
        fallbackPool.push(candidate);
      }
    }

    for (const candidate of fallbackPool) {
      if (distractors.length >= 3) {
        break;
      }
      distractors.push(candidate);
    }

    const options = shuffle([entry, ...distractors], rng);
    const correctIndex = options.findIndex((opt) => opt.id === entry.id);

    return {
      entry,
      options,
      correctIndex,
    };
  });
}
