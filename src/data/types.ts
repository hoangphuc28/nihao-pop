export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type StudyMode =
  | 'home'
  | 'study'
  | 'quiz'
  | 'tones'
  | 'writing'
  | 'dialogue'
  | 'dictionary'
  | 'roadmap'
  | 'teacher'
  | 'community';

export type ToneNumber = 1 | 2 | 3 | 4 | 5;

export type Lang = 'vi' | 'en';

export interface VocabEntry {
  id: string;
  hanzi: string;
  traditional?: string;
  pinyin: string;
  pinyinPlain: string;
  tones: ToneNumber[];
  meaningEn: string[];
  meaningVi?: string;
  hanViet?: string;
  radical?: string;
  pos?: string[];
  hsk: HskLevel;
  freq?: number;
  exampleZh?: string;
  exampleVi?: string;
  note?: string;
}

export interface HskManifestLevel {
  count: number;
  file: string;
  label?: string;
}

export interface HskManifest {
  standard?: 'hsk-3.0' | 'hsk-2.0';
  levels: Record<HskLevel, HskManifestLevel>;
  totalWords: number;
}
