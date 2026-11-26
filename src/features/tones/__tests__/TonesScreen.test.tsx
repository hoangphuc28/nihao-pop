import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VocabEntry } from '../../../data/types';
import { createDefaultProgress, type ProgressState } from '../../../storage/progressStore';
import { soundEngine } from '../../../audio/soundEngine';
import { ttsEngine } from '../../../audio/ttsEngine';
import { TonesScreen } from '../TonesScreen';

const SINGLE_ELIGIBLE: VocabEntry[] = [
  {
    id: 'hsk1-010',
    hanzi: '老师',
    pinyin: 'lǎo shī',
    pinyinPlain: 'lao shi',
    tones: [3, 1],
    meaningEn: ['teacher'],
    meaningVi: 'giáo viên',
    hsk: 1,
  },
];

const MIXED_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk1-001',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3], // excluded sandhi
    meaningEn: ['hello'],
    meaningVi: 'xin chào',
    hsk: 1,
  },
  {
    id: 'hsk1-002',
    hanzi: '妈妈',
    pinyin: 'mā ma',
    pinyinPlain: 'ma ma',
    tones: [1, 5], // excluded neutral
    meaningEn: ['mom'],
    meaningVi: 'mẹ',
    hsk: 1,
  },
  {
    id: 'hsk1-010',
    hanzi: '老师',
    pinyin: 'lǎo shī',
    pinyinPlain: 'lao shi',
    tones: [3, 1], // eligible
    meaningEn: ['teacher'],
    meaningVi: 'giáo viên',
    hsk: 1,
  },
  {
    id: 'hsk1-011',
    hanzi: '中国',
    pinyin: 'zhōng guó',
    pinyinPlain: 'zhong guo',
    tones: [1, 2], // eligible
    meaningEn: ['China'],
    meaningVi: 'Trung Quốc',
    hsk: 1,
  },
];

function makeProgress(overrides?: Partial<ProgressState>): ProgressState {
  const base = createDefaultProgress();
  return {
    ...base,
    ...overrides,
    preferences: {
      ...base.preferences,
      autoPlayTts: false,
      ...(overrides?.preferences ?? {}),
    },
  };
}

describe('TonesScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders 2-pill sub-tab switcher with aria-pressed and defaults to Tone Trainer', () => {
    render(
      <TonesScreen
        entries={MIXED_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    const switcher = screen.getByRole('group');
    expect(switcher).toBeInTheDocument();

    const trainerTab = screen.getByRole('button', { name: /Luyện thanh điệu/i });
    const listeningTab = screen.getByRole('button', { name: /Nghe & chọn thanh điệu/i });
    expect(trainerTab).toHaveAttribute('aria-pressed', 'true');
    expect(listeningTab).toHaveAttribute('aria-pressed', 'false');
  });

  it('plays normal and slow audio and invokes onTtsUnavailable when TTS returns false', async () => {
    const user = userEvent.setup();
    const speakSpy = vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(false);
    const onTtsUnavailable = vi.fn();

    render(
      <TonesScreen
        entries={SINGLE_ELIGIBLE}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
        onTtsUnavailable={onTtsUnavailable}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Nghe bình thường/i }));
    expect(speakSpy).toHaveBeenCalledWith('老师', 'normal');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Nghe chậm/i }));
    expect(speakSpy).toHaveBeenCalledWith('老师', 'slow');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(2);
  });

  it('auto-grades when all tone slots are filled, reveals Hanzi/Pinyin/meaning, plays SFX, and records practice', async () => {
    const user = userEvent.setup();
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const onRecordPractice = vi.fn();

    render(
      <TonesScreen
        entries={SINGLE_ELIGIBLE}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
      />,
    );

    // Initially Hanzi & meaning should not be revealed
    expect(screen.queryByText('老师')).not.toBeInTheDocument();

    // 老师 has tones [3, 1] -> click Tone 3 then Tone 1
    await user.click(screen.getByRole('button', { name: /Thanh 3/i }));
    // Clear button should clear slot before grading
    await user.click(screen.getByRole('button', { name: /Xoá/i }));

    await user.click(screen.getByRole('button', { name: /Thanh 3/i }));
    await user.click(screen.getByRole('button', { name: /Thanh 1/i }));

    expect(correctSpy).toHaveBeenCalled();
    expect(onRecordPractice).toHaveBeenCalledWith('hsk1-010', true, 10);
    expect(screen.getByText('老师')).toBeInTheDocument();
    expect(screen.getByText('giáo viên')).toBeInTheDocument();
    expect(screen.getByText(/Chính xác/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Từ tiếp theo/i })).toBeInTheDocument();
  });

  it('plays wrong SFX and awards 2 XP when tones do not match', async () => {
    const user = userEvent.setup();
    const wrongSpy = vi.spyOn(soundEngine, 'playWrong').mockImplementation(() => {});
    const onRecordPractice = vi.fn();

    render(
      <TonesScreen
        entries={SINGLE_ELIGIBLE}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
      />,
    );

    // 老师 is [3, 1], pick [1, 4]
    await user.click(screen.getByRole('button', { name: /Thanh 1/i }));
    await user.click(screen.getByRole('button', { name: /Thanh 4/i }));

    expect(wrongSpy).toHaveBeenCalled();
    expect(onRecordPractice).toHaveBeenCalledWith('hsk1-010', false, 2);
    expect(screen.getByText(/Chưa đúng/i)).toBeInTheDocument();
    expect(screen.getByText('老师')).toBeInTheDocument();
  });

  it('shows empty state when no entries are eligible for tone trainer', () => {
    const ineligible = MIXED_ENTRIES.slice(0, 2); // 你好 [3,3] and 妈妈 [1,5]
    render(
      <TonesScreen
        entries={ineligible}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    expect(screen.getByText(/Không có từ phù hợp cho bài luyện thanh điệu/i)).toBeInTheDocument();
  });

  it('switches to Listening Quiz, lets user pick a Hanzi option, reveals Pinyin & meaning, and records practice', async () => {
    const user = userEvent.setup();
    const onRecordPractice = vi.fn();
    vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    vi.spyOn(soundEngine, 'playWrong').mockImplementation(() => {});

    render(
      <TonesScreen
        entries={MIXED_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
      />,
    );

    const listeningTab = screen.getByRole('button', { name: /Nghe & chọn thanh điệu/i });
    await user.click(listeningTab);
    expect(listeningTab).toHaveAttribute('aria-pressed', 'true');

    // 4 Hanzi option cards should be displayed
    const optionButtons = screen.getAllByTestId('listening-option');
    expect(optionButtons).toHaveLength(4);

    await user.click(optionButtons[0]);

    expect(onRecordPractice).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('listening-reveal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Từ tiếp theo/i })).toBeInTheDocument();
  });
});
