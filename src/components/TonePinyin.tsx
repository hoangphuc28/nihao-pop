export interface TonePinyinProps {
  pinyin: string;
  tones: number[];
  colored?: boolean;
  className?: string;
}

export const TONE_COLORS: Record<number, string> = {
  1: '#EF4444',
  2: '#D97706',
  3: '#059669',
  4: '#0284C7',
  5: '#64748B',
};

const NEUTRAL_SLATE = '#475569';

export function TonePinyin({
  pinyin,
  tones,
  colored = true,
  className = '',
}: TonePinyinProps) {
  const syllables = pinyin.trim().split(/\s+/).filter(Boolean);

  return (
    <span className={['inline-flex flex-wrap items-baseline gap-1.5 font-bold', className].filter(Boolean).join(' ')}>
      {syllables.map((syllable, index) => {
        const tone = tones[index] ?? 5;
        const color = colored ? (TONE_COLORS[tone] ?? TONE_COLORS[5]) : NEUTRAL_SLATE;

        return (
          <span key={`${syllable}-${index}`} style={{ color }}>
            {syllable}
          </span>
        );
      })}
    </span>
  );
}
