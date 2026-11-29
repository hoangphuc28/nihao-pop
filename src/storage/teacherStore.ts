import type { ToneNumber, VocabEntry } from '../data/types';
import { supabase } from '../lib/supabase';

export const TEACHER_DECKS_STORAGE_KEY = 'nihaopop_teacher_decks_v1';
export const DECK_FOLDERS_STORAGE_KEY = 'nihaopop_deck_folders_v1';

export interface TeacherDeckItem {
  id: string;
  hanzi: string;
  pinyin: string;
  tones: ToneNumber[];
  meaningVi: string;
  meaningEn: string;
  hanViet?: string;
  exampleZh?: string;
  exampleVi?: string;
  note?: string;
}

export interface TeacherDeck {
  id: string;
  ownerId?: string;
  authorName?: string;
  title: string;
  description: string;
  lessonNotes: string;
  folder?: string;
  folders?: string[];
  isPublic?: boolean;
  shareCode: string;
  items: TeacherDeckItem[];
  updatedAt: string;
}

const FOLDER_SEP = ' || ';

export function getDeckFolders(deck: Pick<TeacherDeck, 'folder' | 'folders'>): string[] {
  const list =
    Array.isArray(deck.folders) && deck.folders.length > 0
      ? deck.folders
      : deck.folder
        ? decodeFoldersColumn(deck.folder)
        : [];
  return Array.from(new Set(list.map((f) => f.trim()).filter(Boolean)));
}

export function encodeFoldersColumn(folders: string[]): string | null {
  const clean = Array.from(new Set(folders.map((f) => f.trim()).filter(Boolean)));
  return clean.length > 0 ? clean.join(FOLDER_SEP) : null;
}

export function decodeFoldersColumn(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return Array.from(
    new Set(
      raw
        .split(FOLDER_SEP)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

const TONE_MARK_MAP: Record<string, ToneNumber> = {
  ā: 1, ē: 1, ī: 1, ō: 1, ū: 1, ǖ: 1,
  á: 2, é: 2, í: 2, ó: 2, ú: 2, ǘ: 2,
  ǎ: 3, ě: 3, ǐ: 3, ǒ: 3, ǔ: 3, ǚ: 3,
  à: 4, è: 4, ì: 4, ò: 4, ù: 4, ǜ: 4,
};

export function toPlainPinyin(pinyin: string): string {
  return pinyin
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/gi, 'u')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTonesFromMarkedPinyin(pinyin: string): ToneNumber[] {
  const tokens = pinyin.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [5];
  const tones: ToneNumber[] = [];
  for (const tok of tokens) {
    const numMatch = tok.match(/([1-5])$/);
    if (numMatch) {
      tones.push(Number(numMatch[1]) as ToneNumber);
      continue;
    }
    let found: ToneNumber = 5;
    for (const ch of tok.toLowerCase()) {
      if (TONE_MARK_MAP[ch]) {
        found = TONE_MARK_MAP[ch];
        break;
      }
    }
    tones.push(found);
  }
  return tones.length > 0 ? tones : [5];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | undefined | null): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function extractShareCode(rawInput: string): string {
  const trimmed = rawInput.trim().toUpperCase();
  const match = trimmed.match(/NP-[A-Z0-9]{6}/);
  return match ? match[0] : trimmed;
}

export function generateShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'NP-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function createNewDeck(
  title = '',
  folder?: string | string[],
  options?: { description?: string; isPublic?: boolean; authorName?: string },
): TeacherDeck {
  const folderList = Array.isArray(folder)
    ? Array.from(new Set(folder.map((f) => f.trim()).filter(Boolean)))
    : folder?.trim()
      ? [folder.trim()]
      : [];
  const primaryFolder = folderList[0];
  return {
    id: generateUuid(),
    title,
    description: options?.description ?? '',
    lessonNotes: '',
    ...(primaryFolder ? { folder: primaryFolder, folders: [primaryFolder] } : {}),
    isPublic: options?.isPublic ?? false,
    ...(options?.authorName ? { authorName: options.authorName } : {}),
    shareCode: generateShareCode(),
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export function duplicateDeck(
  source: TeacherDeck,
  targetFolder?: string,
  copySuffix = '(Bản sao)',
): TeacherDeck {
  const cleanTarget = targetFolder?.trim() || undefined;
  const sourceFolder = getDeckFolders(source)[0];
  const sameFolder = cleanTarget === sourceFolder;
  const baseTitle = source.title.trim() || 'Untitled';
  const nextTitle = sameFolder ? `${baseTitle} ${copySuffix}` : baseTitle;
  const now = Date.now();

  return {
    ...source,
    id: generateUuid(),
    title: nextTitle,
    folder: cleanTarget,
    folders: cleanTarget ? [cleanTarget] : [],
    isPublic: false,
    shareCode: generateShareCode(),
    items: source.items.map((it, idx) => ({
      ...it,
      id: `item-${now}-${idx}`,
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function parseBulkCsvLines(rawText: string): TeacherDeckItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: TeacherDeckItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t]/).map((p) => p.trim());
    if (parts.length < 2) continue;
    const hanzi = parts[0];
    const pinyin = parts[1];
    const meaningVi = parts[2] || parts[1];
    const exampleZh = parts[3] || undefined;
    const exampleVi = parts[4] || undefined;
    if (!hanzi) continue;
    items.push({
      id: `item-${Date.now()}-${i}`,
      hanzi,
      pinyin,
      tones: extractTonesFromMarkedPinyin(pinyin),
      meaningVi,
      meaningEn: meaningVi,
      exampleZh,
      exampleVi,
    });
  }
  return items;
}

export function deckToVocabEntries(deck: TeacherDeck): VocabEntry[] {
  return deck.items.map((item, idx) => ({
    id: `deck-${deck.shareCode}-${idx + 1}`,
    hanzi: item.hanzi,
    pinyin: item.pinyin,
    pinyinPlain: toPlainPinyin(item.pinyin),
    tones: item.tones.length > 0 ? item.tones : extractTonesFromMarkedPinyin(item.pinyin),
    meaningVi: item.meaningVi || undefined,
    meaningEn: item.meaningEn ? [item.meaningEn] : [item.meaningVi || item.hanzi],
    hanViet: item.hanViet,
    exampleZh: item.exampleZh,
    exampleVi: item.exampleVi,
    note: item.note,
    hsk: 1,
  }));
}

export function loadLocalTeacherDecks(): TeacherDeck[] {
  try {
    const raw = localStorage.getItem(TEACHER_DECKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TeacherDeck[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalTeacherDecks(decks: TeacherDeck[]): void {
  try {
    localStorage.setItem(TEACHER_DECKS_STORAGE_KEY, JSON.stringify(decks));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalFolders(): string[] {
  try {
    const raw = localStorage.getItem(DECK_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveLocalFolders(folders: string[]): void {
  try {
    const unique = Array.from(new Set(folders.map((f) => f.trim()).filter(Boolean)));
    localStorage.setItem(DECK_FOLDERS_STORAGE_KEY, JSON.stringify(unique));
  } catch {
    // Ignore quota errors
  }
}

export async function listCloudDecks(userId: string): Promise<TeacherDeck[]> {
  if (!supabase) return [];
  const { data: decks, error } = await supabase
    .from('teacher_decks')
    .select('*, teacher_deck_items(*)')
    .eq('owner_id', userId)
    .order('updated_at', { ascending: false });

  if (error || !decks) return [];
  return decks.map((d) => {
    const parsedFolders = decodeFoldersColumn(d.folder);
    return {
      id: d.id,
      ownerId: d.owner_id,
      authorName: d.author_name ? String(d.author_name) : undefined,
      title: d.title,
      description: d.description ?? '',
      lessonNotes: d.lesson_notes ?? '',
      folder: parsedFolders[0],
      folders: parsedFolders,
      isPublic: Boolean(d.is_published),
      shareCode: d.share_code,
      updatedAt: d.updated_at,
      items: (d.teacher_deck_items ?? [])
        .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
        .map((it: Record<string, unknown>) => ({
          id: String(it.id),
          hanzi: String(it.hanzi),
          pinyin: String(it.pinyin),
          tones: Array.isArray(it.tones) ? (it.tones as ToneNumber[]) : [5],
          meaningVi: String(it.meaning_vi ?? ''),
          meaningEn: String(it.meaning_en ?? ''),
          hanViet: it.han_viet ? String(it.han_viet) : undefined,
          exampleZh: it.example_zh ? String(it.example_zh) : undefined,
          exampleVi: it.example_vi ? String(it.example_vi) : undefined,
          note: it.note ? String(it.note) : undefined,
        })),
    };
  });
}

export async function upsertCloudDeck(userId: string, deck: TeacherDeck): Promise<boolean> {
  if (!supabase) return false;
  if (!isValidUuid(deck.id)) {
    console.error('[NihaoPop] Skipping cloud deck sync: non-UUID deck.id', deck.id);
    return false;
  }
  const folderList = getDeckFolders(deck);
  const { error: deckErr } = await supabase.from('teacher_decks').upsert(
    {
      id: deck.id,
      owner_id: userId,
      author_name: deck.authorName ?? null,
      title: deck.title || 'Untitled',
      description: deck.description ?? '',
      lesson_notes: deck.lessonNotes ?? '',
      folder: encodeFoldersColumn(folderList),
      share_code: deck.shareCode,
      is_published: Boolean(deck.isPublic),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (deckErr) {
    console.error('[NihaoPop] Failed to upsert teacher_decks:', deckErr);
    return false;
  }

  const { error: delErr } = await supabase.from('teacher_deck_items').delete().eq('deck_id', deck.id);
  if (delErr) {
    console.error('[NihaoPop] Failed to clear old teacher_deck_items:', delErr);
  }
  if (deck.items.length > 0) {
    const rows = deck.items.map((item, idx) => ({
      deck_id: deck.id,
      position: idx,
      hanzi: item.hanzi || '',
      pinyin: item.pinyin || '',
      tones: Array.isArray(item.tones) && item.tones.length > 0 ? item.tones : [5],
      meaning_vi: item.meaningVi ?? '',
      meaning_en: item.meaningEn ?? item.meaningVi ?? '',
      han_viet: item.hanViet ?? null,
      example_zh: item.exampleZh ?? null,
      example_vi: item.exampleVi ?? null,
      note: item.note ?? null,
    }));
    const { error: itemsErr } = await supabase.from('teacher_deck_items').insert(rows);
    if (itemsErr) {
      console.error('[NihaoPop] Failed to insert teacher_deck_items:', itemsErr);
      return false;
    }
  }
  return true;
}

export async function deleteCloudDeck(deckId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('teacher_decks').delete().eq('id', deckId);
}

export async function listPublicCommunityDecks(): Promise<TeacherDeck[]> {
  const localPublic = loadLocalTeacherDecks().filter((d) => d.isPublic && d.items.length > 0);
  if (!supabase) return localPublic;

  const { data, error } = await supabase
    .from('teacher_decks')
    .select('*, teacher_deck_items(*)')
    .eq('is_published', true)
    .order('updated_at', { ascending: false })
    .limit(60);

  if (error || !data) return localPublic;

  const cloudDecks: TeacherDeck[] = data
    .map((d) => {
      const parsedFolders = decodeFoldersColumn(d.folder);
      return {
        id: d.id,
        ownerId: d.owner_id,
        authorName: d.author_name ? String(d.author_name) : undefined,
        title: d.title,
        description: d.description ?? '',
        lessonNotes: d.lesson_notes ?? '',
        folder: parsedFolders[0],
        folders: parsedFolders,
        isPublic: Boolean(d.is_published),
        shareCode: d.share_code,
        updatedAt: d.updated_at,
        items: (d.teacher_deck_items ?? [])
          .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
          .map((it: Record<string, unknown>) => ({
            id: String(it.id),
            hanzi: String(it.hanzi),
            pinyin: String(it.pinyin),
            tones: Array.isArray(it.tones) ? (it.tones as ToneNumber[]) : [5],
            meaningVi: String(it.meaning_vi ?? ''),
            meaningEn: String(it.meaning_en ?? ''),
            hanViet: it.han_viet ? String(it.han_viet) : undefined,
            exampleZh: it.example_zh ? String(it.example_zh) : undefined,
            exampleVi: it.example_vi ? String(it.example_vi) : undefined,
            note: it.note ? String(it.note) : undefined,
          })),
      };
    })
    .filter((d) => d.items.length > 0);

  const byId = new Map<string, TeacherDeck>();
  for (const d of cloudDecks) byId.set(d.id, d);
  for (const d of localPublic) {
    if (!byId.has(d.id)) byId.set(d.id, d);
  }
  return Array.from(byId.values());
}

export async function fetchDeckByShareCode(shareCode: string): Promise<TeacherDeck | null> {
  const normalized = extractShareCode(shareCode);
  const localMatch = loadLocalTeacherDecks().find(
    (d) => d.shareCode.toUpperCase() === normalized,
  );
  if (localMatch) return localMatch;

  if (!supabase) return null;
  const { data, error } = await supabase
    .from('teacher_decks')
    .select('*, teacher_deck_items(*)')
    .eq('share_code', normalized)
    .eq('is_published', true)
    .maybeSingle();

  if (error || !data) return null;
  const parsedFolders = decodeFoldersColumn(data.folder);
  return {
    id: data.id,
    ownerId: data.owner_id,
    title: data.title,
    description: data.description ?? '',
    lessonNotes: data.lesson_notes ?? '',
    folder: parsedFolders[0],
    folders: parsedFolders,
    shareCode: data.share_code,
    updatedAt: data.updated_at,
    items: (data.teacher_deck_items ?? [])
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map((it: Record<string, unknown>) => ({
        id: String(it.id),
        hanzi: String(it.hanzi),
        pinyin: String(it.pinyin),
        tones: Array.isArray(it.tones) ? (it.tones as ToneNumber[]) : [5],
        meaningVi: String(it.meaning_vi ?? ''),
        meaningEn: String(it.meaning_en ?? ''),
        hanViet: it.han_viet ? String(it.han_viet) : undefined,
        exampleZh: it.example_zh ? String(it.example_zh) : undefined,
        exampleVi: it.example_vi ? String(it.example_vi) : undefined,
        note: it.note ? String(it.note) : undefined,
      })),
  };
}
