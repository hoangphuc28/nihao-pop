import type { Lang } from './types';

export interface TatoebaSentence {
  id: number;
  hanzi: string;
  translation: string;
  owner: string;
}

interface TatoebaApiItem {
  id: number;
  text: string;
  script?: string | null;
  owner?: string;
  translations?: Array<{
    id: number;
    text: string;
    lang: string;
  }>;
}

interface TatoebaApiResponse {
  data?: TatoebaApiItem[];
}

export interface ListeningTopicChip {
  id: string;
  query: string;
  labelVi: string;
  labelEn: string;
}

export const TATOEBA_TOPICS: readonly ListeningTopicChip[] = [
  { id: 'random', query: '', labelVi: 'Ngẫu nhiên', labelEn: 'Random' },
  { id: 'food', query: '吃', labelVi: 'Ăn uống', labelEn: 'Food' },
  { id: 'shop', query: '买', labelVi: 'Mua sắm', labelEn: 'Shopping' },
  { id: 'travel', query: '去', labelVi: 'Đi lại', labelEn: 'Travel' },
  { id: 'work', query: '工作', labelVi: 'Công việc', labelEn: 'Work' },
  { id: 'friend', query: '朋友', labelVi: 'Bạn bè', labelEn: 'Friends' },
  { id: 'study', query: '学习', labelVi: 'Học tập', labelEn: 'Study' },
  { id: 'time', query: '今天', labelVi: 'Đời sống', labelEn: 'Daily Life' },
];

export async function fetchTatoebaMandarinSentences(
  lang: Lang,
  query = '',
  limit = 16,
): Promise<TatoebaSentence[]> {
  const targetTrans = lang === 'vi' ? 'vie' : 'eng';
  const params = new URLSearchParams({
    lang: 'cmn',
    sort: 'random',
    'trans:lang': targetTrans,
    limit: String(limit),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const res = await fetch(`https://api.tatoeba.org/v1/sentences?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Tatoeba API error ${res.status}`);
  }
  const json = (await res.json()) as TatoebaApiResponse;
  const rows = Array.isArray(json.data) ? json.data : [];

  const parsed: TatoebaSentence[] = [];
  const seen = new Set<string>();

  for (const item of rows) {
    // Prefer Simplified Chinese (Hans) or unspecified script
    if (item.script && item.script !== 'Hans') continue;
    const hanzi = item.text?.trim();
    if (!hanzi || seen.has(hanzi)) continue;
    const trans = item.translations?.find((tr) => tr.lang === targetTrans)?.text?.trim();
    if (!trans) continue;
    seen.add(hanzi);
    parsed.push({
      id: item.id,
      hanzi,
      translation: trans,
      owner: item.owner || 'Tatoeba',
    });
  }

  return parsed;
}
