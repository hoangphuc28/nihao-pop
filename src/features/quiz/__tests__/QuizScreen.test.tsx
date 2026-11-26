import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VocabEntry } from '../../../data/types';
import { getDisplayMeaning } from '../../../data/vocabLoader';
import { createDefaultProgress, type ProgressState } from '../../../storage/progressStore';
import { soundEngine } from '../../../audio/soundEngine';
import { ttsEngine } from '../../../audio/ttsEngine';
import { QuizScreen } from '../QuizScreen';

const SAMPLE_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk1-001',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3],
    meaningEn: ['hello'],
    meaningVi: 'xin chào',
    hsk: 1,
  },
  {
    id: 'hsk1-002',
    hanzi: '谢谢',
    pinyin: 'xiè xie',
    pinyinPlain: 'xie xie',
    tones: [4, 5],
    meaningEn: ['thanks'],
    meaningVi: 'cảm ơn',
    hsk: 1,
  },
  {
    id: 'hsk1-003',
    hanzi: '再见',
    pinyin: 'zài jiàn',
    pinyinPlain: 'zai jian',
    tones: [4, 4],
    meaningEn: ['goodbye'],
    meaningVi: 'tạm biệt',
    hsk: 1,
  },
  {
    id: 'hsk1-004',
    hanzi: '老师',
    pinyin: 'lǎo shī',
    pinyinPlain: 'lao shi',
    tones: [3, 1],
    meaningEn: ['teacher'],
    meaningVi: 'giáo viên',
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
      ...(overrides?.preferences ?? {}),
    },
  };
}

function findCurrentEntryFromPrompt(entries: VocabEntry[]): VocabEntry {
  const promptEl = screen.getByTestId('quiz-prompt');
  const text = promptEl.textContent ?? '';
  const match = entries.find(
    (e) =>
      text.includes(e.hanzi) ||
      text.includes(getDisplayMeaning(e, 'vi')) ||
      text.includes(e.pinyin),
  );
  if (!match) {
    throw new Error(`Could not identify entry from prompt: "${text}"`);
  }
  return match;
}

describe('QuizScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders 2-pill sub-tab switcher (Quick Quiz | Pop Match) and defaults to Quick Quiz', () => {
    render(
      <QuizScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    const quickTab = screen.getByRole('button', { name: /Kiểm tra nhanh/i });
    const matchTab = screen.getByRole('button', { name: /Ghép thẻ Pop/i });

    expect(quickTab).toHaveAttribute('aria-pressed', 'true');
    expect(matchTab).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/Câu 1 \/ 4/i)).toBeInTheDocument();
    expect(screen.getAllByTestId('quiz-option')).toHaveLength(4);
  });

  it('records correct Quick Quiz answer with +10 XP, plays SFX, auto-plays TTS, and shows combo', async () => {
    const user = userEvent.setup();
    const onRecordPractice = vi.fn();
    const onTtsUnavailable = vi.fn();
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const speakSpy = vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(false);

    render(
      <QuizScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress({ preferences: { ...createDefaultProgress().preferences, autoPlayTts: true } })}
        onRecordPractice={onRecordPractice}
        onTtsUnavailable={onTtsUnavailable}
      />,
    );

    const current = findCurrentEntryFromPrompt(SAMPLE_ENTRIES);
    const options = screen.getAllByTestId('quiz-option');
    const correctBtn = options.find(
      (btn) =>
        btn.textContent?.includes(current.hanzi) ||
        btn.textContent?.includes(getDisplayMeaning(current, 'vi')),
    );
    expect(correctBtn).toBeDefined();

    await user.click(correctBtn!);

    expect(onRecordPractice).toHaveBeenCalledWith(current.id, true, 10);
    expect(correctSpy).toHaveBeenCalled();
    expect(speakSpy).toHaveBeenCalledWith(current.hanzi, 'normal');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Combo x1/i)).toBeInTheDocument();
  });

  it('records wrong Quick Quiz answer with +2 XP and plays wrong SFX', async () => {
    const user = userEvent.setup();
    const onRecordPractice = vi.fn();
    const wrongSpy = vi.spyOn(soundEngine, 'playWrong').mockImplementation(() => {});
    vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(true);

    render(
      <QuizScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress({ preferences: { ...createDefaultProgress().preferences, autoPlayTts: false } })}
        onRecordPractice={onRecordPractice}
      />,
    );

    const current = findCurrentEntryFromPrompt(SAMPLE_ENTRIES);
    const options = screen.getAllByTestId('quiz-option');
    const wrongBtn = options.find(
      (btn) =>
        !btn.textContent?.includes(current.hanzi) &&
        !btn.textContent?.includes(getDisplayMeaning(current, 'vi')),
    );
    expect(wrongBtn).toBeDefined();

    await user.click(wrongBtn!);

    expect(onRecordPractice).toHaveBeenCalledWith(current.id, false, 2);
    expect(wrongSpy).toHaveBeenCalledTimes(1);
  });

  it('completes a Quick Quiz round and displays accuracy, XP earned, and 1-click Play Again', () => {
    vi.useFakeTimers();
    const onRecordPractice = vi.fn();
    vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const victorySpy = vi.spyOn(soundEngine, 'playVictory').mockImplementation(() => {});
    vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(true);

    const twoEntries = SAMPLE_ENTRIES.slice(0, 2);
    render(
      <QuizScreen
        entries={twoEntries}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
      />,
    );

    // Answer both questions correctly
    for (let i = 0; i < 2; i++) {
      const current = findCurrentEntryFromPrompt(twoEntries);
      const options = screen.getAllByTestId('quiz-option');
      const correctBtn = options.find(
        (btn) =>
          btn.textContent?.includes(current.hanzi) ||
          btn.textContent?.includes(getDisplayMeaning(current, 'vi')),
      )!;
      fireEvent.click(correctBtn);
      act(() => {
        vi.advanceTimersByTime(1500);
      });
    }

    expect(victorySpy).toHaveBeenCalled();
    expect(screen.getByText('Hoàn thành vòng chơi!')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText(/\+20 XP/i)).toBeInTheDocument();

    // 1-click Play Again restarts round
    fireEvent.click(screen.getByRole('button', { name: /Chơi lại/i }));
    expect(screen.getByText(/Câu 1 \/ 2/i)).toBeInTheDocument();
  });

  it('switches to Pop Match in 1 click, matches valid pairs, rejects mismatches, and shows completion card', () => {
    vi.useFakeTimers();
    const onRecordPractice = vi.fn();
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const wrongSpy = vi.spyOn(soundEngine, 'playWrong').mockImplementation(() => {});
    const victorySpy = vi.spyOn(soundEngine, 'playVictory').mockImplementation(() => {});

    const twoEntries = SAMPLE_ENTRIES.slice(0, 2);
    render(
      <QuizScreen
        entries={twoEntries}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
      />,
    );

    // Switch to Pop Match
    fireEvent.click(screen.getByRole('button', { name: /Ghép thẻ Pop/i }));
    expect(screen.getByText('0 / 2 cặp')).toBeInTheDocument();

    const tiles = screen.getAllByTestId('match-tile');
    expect(tiles).toHaveLength(4);

    // 1. Trigger a mismatch: 你好 + cảm ơn
    const nihaoTile = tiles.find((t) => t.textContent?.includes('你好'))!;
    const camOnTile = tiles.find((t) => t.textContent?.includes('cảm ơn'))!;
    fireEvent.click(nihaoTile);
    fireEvent.click(camOnTile);

    expect(wrongSpy).toHaveBeenCalledTimes(1);
    expect(onRecordPractice).not.toHaveBeenCalled();

    // Advance past brief mismatch flash
    act(() => {
      vi.advanceTimersByTime(600);
    });

    // 2. Match pair 1: 你好 + xin chào
    const xinChaoTile = tiles.find((t) => t.textContent?.includes('xin chào'))!;
    fireEvent.click(nihaoTile);
    fireEvent.click(xinChaoTile);

    expect(correctSpy).toHaveBeenCalled();
    expect(onRecordPractice).toHaveBeenCalledWith('hsk1-001', true, 8);
    expect(screen.getByText('1 / 2 cặp')).toBeInTheDocument();

    // 3. Match pair 2: 谢谢 + cảm ơn
    const xiexieTile = tiles.find((t) => t.textContent?.includes('谢谢'))!;
    fireEvent.click(xiexieTile);
    fireEvent.click(camOnTile);

    expect(onRecordPractice).toHaveBeenCalledWith('hsk1-002', true, 8);
    expect(victorySpy).toHaveBeenCalled();
    expect(screen.getByText('Ghép xong tất cả cặp từ!')).toBeInTheDocument();

    // 1-click Play Again resets board
    fireEvent.click(screen.getByRole('button', { name: /Chơi lại/i }));
    expect(screen.getByText('0 / 2 cặp')).toBeInTheDocument();
  });

  it('plays TTS when clicking the speaker button on a Quick Quiz card', async () => {
    const user = userEvent.setup();
    const speakSpy = vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(true);

    render(
      <QuizScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    const current = findCurrentEntryFromPrompt(SAMPLE_ENTRIES);
    await user.click(screen.getByRole('button', { name: /Nghe bình thường/i }));

    expect(speakSpy).toHaveBeenCalledWith(current.hanzi, 'normal');
  });
});
