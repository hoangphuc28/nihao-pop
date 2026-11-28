import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VocabEntry } from '../../../data/types';
import { createDefaultProgress, type ProgressState } from '../../../storage/progressStore';
import { soundEngine } from '../../../audio/soundEngine';
import { ttsEngine } from '../../../audio/ttsEngine';
import { StudyScreen } from '../StudyScreen';

const SAMPLE_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk1-001',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3],
    meaningEn: ['hello', 'hi'],
    meaningVi: 'xin chào',
    hanViet: 'NHĨ HẢO',
    radical: '亻',
    pos: ['interj'],
    hsk: 1,
  },
  {
    id: 'hsk1-002',
    hanzi: '谢谢',
    pinyin: 'xiè xie',
    pinyinPlain: 'xie xie',
    tones: [4, 5],
    meaningEn: ['to thank', 'thanks'],
    meaningVi: 'cảm ơn',
    hanViet: 'TẠ TẠ',
    radical: '讠',
    pos: ['v'],
    hsk: 1,
  },
  {
    id: 'hsk1-003',
    hanzi: '再见',
    pinyin: 'zài jiàn',
    pinyinPlain: 'zai jian',
    tones: [4, 4],
    meaningEn: ['goodbye', 'see you again'],
    meaningVi: 'tạm biệt',
    hanViet: 'TÁI KIẾN',
    radical: '冂',
    pos: ['v'],
    hsk: 1,
  },
];

function makeEntries(count: number): VocabEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `hsk1-${String(idx + 1).padStart(3, '0')}`,
    hanzi: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].hanzi : `字${idx + 1}`,
    pinyin: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].pinyin : 'zì',
    pinyinPlain: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].pinyinPlain : 'zi',
    tones: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].tones : [4],
    meaningEn: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].meaningEn : [`word ${idx + 1}`],
    meaningVi: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].meaningVi : `từ ${idx + 1}`,
    hanViet: idx < SAMPLE_ENTRIES.length ? SAMPLE_ENTRIES[idx].hanViet : `TỰ ${idx + 1}`,
    radical: '子',
    pos: ['n'],
    hsk: 1,
  }));
}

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

describe('StudyScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Due Today pill with accurate count and Unit Deck pills', () => {
    const entries = makeEntries(25);
    const past = Date.now() - 60_000;
    const progress = makeProgress({
      cards: {
        'hsk1-001': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: past,
          correctCount: 1,
          wrongCount: 0,
        },
        'hsk1-002': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: past,
          correctCount: 1,
          wrongCount: 0,
        },
        'hsk1-003': {
          status: 'mastered',
          intervalDays: 30,
          easeFactor: 2.6,
          reps: 5,
          dueAt: Date.now() + 86_400_000 * 30,
          correctCount: 5,
          wrongCount: 0,
        },
        // Out-of-level due card must NOT be counted
        'hsk2-999': {
          status: 'learning',
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          dueAt: past,
          correctCount: 1,
          wrongCount: 0,
        },
      },
    });

    render(
      <StudyScreen
        entries={entries}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    const queueGroup = screen.getByRole('group', { name: /Study queues/i });
    expect(queueGroup).toBeInTheDocument();

    const duePill = screen.getByRole('button', { name: /Cần ôn hôm nay/i });
    expect(duePill).toBeInTheDocument();
    expect(duePill).toHaveTextContent('2');
    expect(duePill).toHaveAttribute('aria-pressed', 'true');

    const unit1Pill = screen.getByRole('button', { name: /Unit 1/i });
    expect(unit1Pill).toBeInTheDocument();
    expect(unit1Pill).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /Unit 2/i })).toBeInTheDocument();
    // Defaults to Due queue when due cards exist
    expect(within(screen.getByTestId('study-flashcard')).getByText('你好')).toBeInTheDocument();
  });

  it('flips flashcard on click or Space to reveal meaning, Hán-Việt badge, and 3 rating buttons', async () => {
    const user = userEvent.setup();
    const flipSpy = vi.spyOn(soundEngine, 'playFlip').mockImplementation(() => {});
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    // Before flip: rating buttons are not visible
    expect(screen.queryByRole('button', { name: /Học lại/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nhớ/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rất dễ/i })).not.toBeInTheDocument();

    // Click card to flip
    await user.click(screen.getByTestId('study-flashcard'));

    expect(flipSpy).toHaveBeenCalledTimes(1);
    expect(within(screen.getByTestId('study-flashcard')).getByText('xin chào')).toBeInTheDocument();
    expect(screen.getByText('NHĨ HẢO')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Học lại/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nhớ/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rất dễ/i })).toBeInTheDocument();

    // Press Space to flip back
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.queryByText('NHĨ HẢO')).not.toBeInTheDocument();

    // Press Space again to flip open
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getByText('NHĨ HẢO')).toBeInTheDocument();
  });

  it('invokes onRateCard(entry.id, "good") and advances to the next card on button click or key "2"', async () => {
    const user = userEvent.setup();
    const onRateCard = vi.fn();
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={onRateCard}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    // Card 1: 你好
    expect(within(screen.getByTestId('study-flashcard')).getByText('你好')).toBeInTheDocument();
    await user.click(screen.getByTestId('study-flashcard'));
    await user.click(screen.getByRole('button', { name: /Nhớ/i }));

    expect(onRateCard).toHaveBeenCalledWith('hsk1-001', 'good');
    expect(correctSpy).toHaveBeenCalled();

    // Advanced to Card 2: 谢谢 (front side)
    expect(within(screen.getByTestId('study-flashcard')).getByText('谢谢')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nhớ/i })).not.toBeInTheDocument();

    // Flip Card 2 via Space and rate via key '2'
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    fireEvent.keyDown(window, { key: '2', code: 'Digit2' });

    expect(onRateCard).toHaveBeenCalledWith('hsk1-002', 'good');
    // Advanced to Card 3: 再见
    expect(within(screen.getByTestId('study-flashcard')).getByText('再见')).toBeInTheDocument();
  });

  it('invokes onJumpToWriting(entry) when clicking Practice Writing on the back', async () => {
    const user = userEvent.setup();
    const onJumpToWriting = vi.fn();
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={onJumpToWriting}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('study-flashcard'));
    await user.click(screen.getByRole('button', { name: /Tập viết chữ này/i }));

    expect(onJumpToWriting).toHaveBeenCalledTimes(1);
    expect(onJumpToWriting).toHaveBeenCalledWith(SAMPLE_ENTRIES[0]);
  });

  it('shows celebratory completion state when Due queue is empty with 1-click button to study Unit 1', async () => {
    const user = userEvent.setup();
    const progress = makeProgress(); // 0 due cards

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    // Defaults to Unit 1 when Due is empty; switch to Due Today pill
    await user.click(screen.getByRole('button', { name: /Cần ôn hôm nay/i }));

    expect(screen.getByText('Đã ôn xong hôm nay!')).toBeInTheDocument();

    const jumpUnit1Btn = screen.getByRole('button', { name: /Học bộ thẻ cấp độ/i });
    await user.click(jumpUnit1Btn);

    // Back in Unit 1 studying first card
    expect(within(screen.getByTestId('study-flashcard')).getByText('你好')).toBeInTheDocument();
  });

  it('calls ttsEngine.speakChinese on speaker buttons and R shortcut, and notifies onTtsUnavailable when false', async () => {
    const user = userEvent.setup();
    const onTtsUnavailable = vi.fn();
    const speakSpy = vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(false);
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
        onTtsUnavailable={onTtsUnavailable}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Nghe bình thường/i }));
    expect(speakSpy).toHaveBeenCalledWith('你好', 'normal');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Nghe chậm/i }));
    expect(speakSpy).toHaveBeenCalledWith('你好', 'slow');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    expect(speakSpy).toHaveBeenCalledWith('你好', 'normal');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(3);
  });

  it('ignores 1/2/3 shortcuts before flipping, supports 1 (Again) and 3 (Easy) after flipping, and toggles pinyin without flipping', async () => {
    const user = userEvent.setup();
    const onRateCard = vi.fn();
    const onToggleShowPinyin = vi.fn();
    const wrongSpy = vi.spyOn(soundEngine, 'playWrong').mockImplementation(() => {});
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={SAMPLE_ENTRIES}
        progress={progress}
        onRateCard={onRateCard}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={onToggleShowPinyin}
      />,
    );

    // 1/2/3 before flipping should be ignored
    fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
    fireEvent.keyDown(window, { key: '3', code: 'Digit3' });
    expect(onRateCard).not.toHaveBeenCalled();

    // Toggling pinyin should NOT flip card
    await user.click(screen.getByRole('button', { name: /Ẩn Pinyin/i }));
    expect(onToggleShowPinyin).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Học lại/i })).not.toBeInTheDocument();

    // Flip and rate Again with key '1'
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
    expect(onRateCard).toHaveBeenCalledWith('hsk1-001', 'again');
    expect(wrongSpy).toHaveBeenCalledTimes(1);

    // Card 2: flip and rate Easy with key '3'
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    fireEvent.keyDown(window, { key: '3', code: 'Digit3' });
    expect(onRateCard).toHaveBeenCalledWith('hsk1-002', 'easy');
    expect(correctSpy).toHaveBeenCalledWith(1);
  });

  it('shows deck-complete state after finishing all cards in a unit deck and allows replaying', async () => {
    const user = userEvent.setup();
    const progress = makeProgress();

    render(
      <StudyScreen
        entries={[SAMPLE_ENTRIES[0]]}
        progress={progress}
        onRateCard={vi.fn()}
        onJumpToWriting={vi.fn()}
        onToggleShowPinyin={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('study-flashcard'));
    await user.click(screen.getByRole('button', { name: /Nhớ/i }));

    expect(screen.getByText('Đã ôn xong hôm nay!')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Chơi lại/i }));
    expect(within(screen.getByTestId('study-flashcard')).getByText('你好')).toBeInTheDocument();
  });
});
