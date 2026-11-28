import type { Lang, VocabEntry } from '../data/types';
import { getDisplayMeaning, hasMeaningForLang } from '../data/vocabLoader';
import { isDue, type WordProgress } from './srs';

export type QuizKind = 'hanzi-to-meaning' | 'meaning-to-hanzi' | 'pinyin-to-hanzi';

export interface QuizQuestion {
  entry: VocabEntry;
  kind: QuizKind;
  options: VocabEntry[];
  correctIndex: number;
}

export interface MatchTile {
  tileId: string;
  vocabId: string;
  side: 'hanzi' | 'meaning';
  label: string;
  sublabel?: string;
}

const QUIZ_KINDS: readonly QuizKind[] = [
  'hanzi-to-meaning',
  'meaning-to-hanzi',
  'pinyin-to-hanzi',
];

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function isPriorityWord(card: WordProgress | undefined): boolean {
  if (!card) {
    return false;
  }
  return isDue(card) || card.wrongCount > card.correctCount;
}

function deduplicateById(entries: readonly VocabEntry[]): VocabEntry[] {
  const seen = new Set<string>();
  const unique: VocabEntry[] = [];
  for (const entry of entries) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      unique.push(entry);
    }
  }
  return unique;
}

function pickOptions(
  target: VocabEntry,
  pool: readonly VocabEntry[],
  kind: QuizKind,
  rng: () => number,
): { options: VocabEntry[]; correctIndex: number } {
  const maxOptions = Math.min(4, pool.length);
  const chosen: VocabEntry[] = [target];
  const usedIds = new Set<string>([target.id]);
  const usedHanzi = new Set<string>([normalizeText(target.hanzi)]);
  const usedPinyin = new Set<string>([normalizeText(target.pinyin)]);
  const usedVi = new Set<string>([normalizeText(getDisplayMeaning(target, 'vi'))]);
  const usedEn = new Set<string>([normalizeText(getDisplayMeaning(target, 'en'))]);
  const requireDistinctPinyin = kind === 'pinyin-to-hanzi';

  const candidates = shuffle(pool, rng);

  // First pass: enforce distinct id, distinct hanzi, distinct meanings in both languages,
  // and distinct normalized pinyin when kind === 'pinyin-to-hanzi' (prevents homophone ambiguity)
  for (const candidate of candidates) {
    if (chosen.length >= maxOptions) {
      break;
    }
    const hanziKey = normalizeText(candidate.hanzi);
    const pinyinKey = normalizeText(candidate.pinyin);
    const viKey = normalizeText(getDisplayMeaning(candidate, 'vi'));
    const enKey = normalizeText(getDisplayMeaning(candidate, 'en'));

    if (
      usedIds.has(candidate.id) ||
      usedHanzi.has(hanziKey) ||
      (requireDistinctPinyin && usedPinyin.has(pinyinKey)) ||
      usedVi.has(viKey) ||
      usedEn.has(enKey)
    ) {
      continue;
    }

    chosen.push(candidate);
    usedIds.add(candidate.id);
    usedHanzi.add(hanziKey);
    usedPinyin.add(pinyinKey);
    usedVi.add(viKey);
    usedEn.add(enKey);
  }

  // Second pass (only for *-to-hanzi kinds where meanings aren't displayed on option buttons):
  // fill remaining slots with distinct id, hanzi, and (for pinyin-to-hanzi) distinct pinyin
  // if strict meaning filtering left fewer than maxOptions.
  if (chosen.length < maxOptions && kind !== 'hanzi-to-meaning') {
    for (const candidate of candidates) {
      if (chosen.length >= maxOptions) {
        break;
      }
      const hanziKey = normalizeText(candidate.hanzi);
      const pinyinKey = normalizeText(candidate.pinyin);
      if (
        usedIds.has(candidate.id) ||
        usedHanzi.has(hanziKey) ||
        (requireDistinctPinyin && usedPinyin.has(pinyinKey))
      ) {
        continue;
      }
      chosen.push(candidate);
      usedIds.add(candidate.id);
      usedHanzi.add(hanziKey);
      usedPinyin.add(pinyinKey);
    }
  }

  const options = shuffle(chosen, rng);
  const correctIndex = options.findIndex((opt) => opt.id === target.id);

  return { options, correctIndex };
}

export type QuizOrderMode = 'random' | 'linear';

export function generateQuizQuestions(
  entries: VocabEntry[],
  cards: Record<string, WordProgress>,
  count: number = 10,
  rng: () => number = Math.random,
  lang: Lang = 'vi',
  orderMode: QuizOrderMode = 'random',
): QuizQuestion[] {
  const safeCount = Math.floor(count);
  if (entries.length === 0 || safeCount <= 0) {
    return [];
  }

  const allUnique = deduplicateById(entries);
  // Lock language consistency in Vietnamese mode: never mix VI and EN options in the same question
  const viOnly = lang === 'vi' ? allUnique.filter((e) => hasMeaningForLang(e, 'vi')) : allUnique;
  const uniqueEntries =
    lang === 'vi' && viOnly.length >= Math.min(4, allUnique.length) ? viOnly : allUnique;

  let ordered: VocabEntry[];
  if (orderMode === 'linear') {
    // Sequential 1 -> N order through the lesson
    ordered = [...uniqueEntries];
  } else {
    // 3-tier priority ordering:
    // Tier 1: Weak / missed / due unmastered words (highest priority — pushed to front!)
    // Tier 2: Unseen or currently learning words (not yet mastered)
    // Tier 3: Already mastered words (reviewed last)
    const weakPriorityPool: VocabEntry[] = [];
    const learningOrNewPool: VocabEntry[] = [];
    const masteredPool: VocabEntry[] = [];

    for (const entry of uniqueEntries) {
      const card = cards[entry.id];
      if (isPriorityWord(card) || (card && card.wrongCount > 0 && card.status !== 'mastered')) {
        weakPriorityPool.push(entry);
      } else if (!card || card.status !== 'mastered') {
        learningOrNewPool.push(entry);
      } else {
        masteredPool.push(entry);
      }
    }

    ordered = [
      ...shuffle(weakPriorityPool, rng),
      ...shuffle(learningOrNewPool, rng),
      ...shuffle(masteredPool, rng),
    ];
  }

  const selected = ordered.slice(0, Math.min(safeCount, ordered.length));

  return selected.map((entry, index) => {
    const kind = QUIZ_KINDS[index % QUIZ_KINDS.length];
    const { options, correctIndex } = pickOptions(entry, uniqueEntries, kind, rng);
    return {
      entry,
      kind,
      options,
      correctIndex,
    };
  });
}

export function generateMatchBoard(
  entries: VocabEntry[],
  lang: Lang,
  pairCount: number = 6,
  rng: () => number = Math.random,
): MatchTile[] {
  const safePairCount = Math.floor(pairCount);
  if (entries.length === 0 || safePairCount <= 0) {
    return [];
  }

  const allUnique = deduplicateById(entries);
  const viOnly = lang === 'vi' ? allUnique.filter((e) => hasMeaningForLang(e, 'vi')) : allUnique;
  const eligible =
    lang === 'vi' && viOnly.length >= Math.min(safePairCount, allUnique.length)
      ? viOnly
      : allUnique;

  const shuffled = shuffle(eligible, rng);
  const selected: VocabEntry[] = [];
  const usedHanzi = new Set<string>();
  const usedMeanings = new Set<string>();

  for (const entry of shuffled) {
    if (selected.length >= safePairCount) {
      break;
    }
    const hanziKey = normalizeText(entry.hanzi);
    const meaningKey = normalizeText(getDisplayMeaning(entry, lang));

    if (usedHanzi.has(hanziKey) || usedMeanings.has(meaningKey)) {
      continue;
    }

    selected.push(entry);
    usedHanzi.add(hanziKey);
    usedMeanings.add(meaningKey);
  }

  const tiles: MatchTile[] = [];
  for (const entry of selected) {
    tiles.push({
      tileId: `${entry.id}:hanzi`,
      vocabId: entry.id,
      side: 'hanzi',
      label: entry.hanzi,
      sublabel: entry.pinyin,
    });
    tiles.push({
      tileId: `${entry.id}:meaning`,
      vocabId: entry.id,
      side: 'meaning',
      label: getDisplayMeaning(entry, lang),
    });
  }

  return shuffle(tiles, rng);
}
