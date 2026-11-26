export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type StudyMode = 'study' | 'quiz' | 'tones' | 'writing' | 'dictionary';

export type ToneNumber = 1 | 2 | 3 | 4 | 5;

export type Lang = 'vi' | 'en';

export interface VocabEntry {
  id: string;              // e.g. "hsk1-001"
  hanzi: string;           // Simplified Chinese, e.g. "你好"
  traditional?: string;    // Traditional variant if different
  pinyin: string;          // Marked Pinyin, e.g. "nǐ hǎo"
  pinyinPlain: string;     // Searchable ascii without tone marks, e.g. "ni hao"
  tones: ToneNumber[];     // Per-syllable tone 1..5, e.g. [3, 3]
  meaningEn: string[];     // English glosses
  meaningVi?: string;      // Natural Vietnamese meaning (100% on HSK 1-2, verified single chars on 3-6)
  hanViet?: string;        // Sino-Vietnamese reading, e.g. "NHĨ HẢO"
  radical?: string;        // Primary radical
  pos?: string[];          // Parts of speech
  hsk: HskLevel;
  freq?: number;
}

export interface HskManifest {
  levels: Record<HskLevel, { count: number; file: string }>;
  totalWords: number;
}
