/**
 * Content moderation filter for user-generated decks and vocabulary entries.
 * Blocks profanity, vulgarity, hate speech, explicit terms, and spam across
 * Vietnamese (with/without diacritics), English, and Chinese.
 */

export interface ModerationResult {
  allowed: boolean;
  flaggedTerm?: string;
}

/**
 * Strip Vietnamese diacritics and normalize whitespace/punctuation for matching.
 */
function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Whole-word / phrase blocked terms (normalized, lowercase, no diacritics)
const BLOCKED_PHRASES_LATIN: readonly string[] = [
  // Vietnamese profanity & explicit terms
  'dit me',
  'du ma',
  'du me',
  'dm',
  'dmm',
  'dcm',
  'dcmm',
  'vcl',
  'vl',
  'cc',
  'clmm',
  'clm',
  'cmm',
  'con cac',
  'cai lon',
  'mat lon',
  'xao lon',
  'nhu lon',
  'dau buoi',
  'buoi',
  'cac',
  'lon',
  'dit',
  'deo',
  'chich',
  'xoac',
  'cave',
  'di diem',
  'cho de',
  'suc vat',
  'khon nan',
  'oc cho',
  'ngu nhu cho',
  'thang ngu',
  'con cho',
  'me may',
  'bo may',
  'ba may',
  'cha may',
  'khung bo',
  'tu tu',
  'ma tuy',
  'hiep dam',
  'khieu dam',
  'sex',
  'porn',
  'hentai',
  'xxx',
  // English profanity, slurs & explicit terms
  'fuck',
  'fucking',
  'fucker',
  'motherfucker',
  'shit',
  'bullshit',
  'bitch',
  'bastard',
  'asshole',
  'dick',
  'pussy',
  'cock',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'faggot',
  'retard',
  'rape',
  'suicide',
  'terrorist',
  'cocaine',
  'heroin',
];

// Chinese sensitive / profane terms (substring match on Hanzi)
const BLOCKED_TERMS_HANZI: readonly string[] = [
  '操你妈',
  '草泥马',
  '他妈的',
  '傻逼',
  '煞笔',
  '妈的',
  '滚蛋',
  '去死',
  '贱人',
  '婊子',
  '王八蛋',
  '狗娘养',
  '色情',
  '强奸',
  '毒品',
  '自杀',
  '恐怖分子',
  '法轮功',
];

/**
 * Check a single text string against the sensitive-word filter.
 */
export function checkContentSafety(text: string): ModerationResult {
  if (!text || !text.trim()) {
    return { allowed: true };
  }

  // 1. Check Chinese Hanzi terms directly (no word boundaries in Chinese)
  for (const term of BLOCKED_TERMS_HANZI) {
    if (text.includes(term)) {
      return { allowed: false, flaggedTerm: term };
    }
  }

  // 2. Check normalized Latin/Vietnamese phrases with whole-word boundaries
  const normalized = normalizeText(text);
  if (!normalized) {
    return { allowed: true };
  }

  const padded = ` ${normalized} `;
  for (const phrase of BLOCKED_PHRASES_LATIN) {
    if (padded.includes(` ${phrase} `)) {
      return { allowed: false, flaggedTerm: phrase };
    }
  }

  return { allowed: true };
}

/**
 * Check multiple text fields at once and return the first violation (if any).
 */
export function checkFieldsSafety(fields: Array<string | undefined | null>): ModerationResult {
  for (const field of fields) {
    if (!field) continue;
    const res = checkContentSafety(field);
    if (!res.allowed) {
      return res;
    }
  }
  return { allowed: true };
}
