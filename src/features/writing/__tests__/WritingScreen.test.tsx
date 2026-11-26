import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VocabEntry } from '../../../data/types';
import { createDefaultProgress, type ProgressState } from '../../../storage/progressStore';
import { soundEngine } from '../../../audio/soundEngine';
import { ttsEngine } from '../../../audio/ttsEngine';
import { t } from '../../../i18n';

interface MockWriterInstance {
  animateCharacter: ReturnType<typeof vi.fn>;
  quiz: ReturnType<typeof vi.fn>;
  cancelQuiz: ReturnType<typeof vi.fn>;
  pauseAnimation: ReturnType<typeof vi.fn>;
  showOutline: ReturnType<typeof vi.fn>;
  hideOutline: ReturnType<typeof vi.fn>;
}

const { createMock, createdInstances, lastCreateOptions } = vi.hoisted(() => {
  const instances: MockWriterInstance[] = [];
  const optionsList: Array<Record<string, unknown>> = [];
  const create = vi.fn((el: HTMLElement, _char: string, opts: Record<string, unknown> = {}) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('data-testid', 'hanzi-svg');
    el.appendChild(svg);

    const inst: MockWriterInstance = {
      animateCharacter: vi.fn(),
      quiz: vi.fn(),
      cancelQuiz: vi.fn(),
      pauseAnimation: vi.fn(),
      showOutline: vi.fn(),
      hideOutline: vi.fn(),
    };
    instances.push(inst);
    optionsList.push(opts);
    return inst;
  });

  return {
    createMock: create,
    createdInstances: instances,
    lastCreateOptions: optionsList,
  };
});

vi.mock('hanzi-writer', () => ({
  default: {
    create: createMock,
  },
}));

import { WritingScreen } from '../WritingScreen';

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
    hanzi: '水',
    pinyin: 'shuǐ',
    pinyinPlain: 'shui',
    tones: [3],
    meaningEn: ['water'],
    meaningVi: 'nước',
    hsk: 1,
  },
  {
    id: 'hsk1-003',
    hanzi: '中国',
    pinyin: 'zhōng guó',
    pinyinPlain: 'zhong guo',
    tones: [1, 2],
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
      ...(overrides?.preferences ?? {}),
    },
  };
}

describe('WritingScreen (Review Focus #5)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    createMock.mockClear();
    createdInstances.length = 0;
    lastCreateOptions.length = 0;
  });

  it('initializes HanziWriter with expected colors and cleans up previous SVG on character switch & unmount', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][1]).toBe('你');
    expect(lastCreateOptions[0]).toMatchObject({
      strokeColor: '#1E293B',
      radicalColor: '#FF7A59',
      highlightColor: '#10B981',
      drawingColor: '#FF5A5F',
      showOutline: true,
    });
    expect(screen.getAllByTestId('hanzi-svg')).toHaveLength(1);

    // Switch to second character '好' in '你好'
    const charPill = screen.getByRole('button', { name: '好' });
    await user.click(charPill);

    expect(createdInstances[0].cancelQuiz).toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[1][1]).toBe('好');
    // Must not stack duplicate SVGs
    expect(screen.getAllByTestId('hanzi-svg')).toHaveLength(1);

    unmount();
    expect(createdInstances[1].cancelQuiz).toHaveBeenCalled();
  });

  it('respects initialEntry prop immediately on mount', () => {
    render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        initialEntry={SAMPLE_ENTRIES[2]}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][1]).toBe('中');
  });

  it('filters word picker by search query and lets user switch words', async () => {
    const user = userEvent.setup();
    render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    const searchInput = screen.getByPlaceholderText(/Tìm chữ Hán để tập viết/i);
    await user.type(searchInput, 'shui');

    const waterBtn = screen.getByRole('button', { name: /水/ });
    await user.click(waterBtn);

    expect(createMock).toHaveBeenLastCalledWith(
      expect.any(HTMLElement),
      '水',
      expect.any(Object),
    );
  });

  it('supports Animate, Quiz completion (+12 XP & SFX), Outline toggle, and TTS', async () => {
    const user = userEvent.setup();
    const correctSpy = vi.spyOn(soundEngine, 'playCorrect').mockImplementation(() => {});
    const speakSpy = vi.spyOn(ttsEngine, 'speakChinese').mockReturnValue(false);
    const onRecordPractice = vi.fn();
    const onTtsUnavailable = vi.fn();

    render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={onRecordPractice}
        onTtsUnavailable={onTtsUnavailable}
      />,
    );

    const writer = createdInstances[0];

    await user.click(screen.getByRole('button', { name: /Xem mẫu/i }));
    expect(writer.animateCharacter).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Tự viết/i }));
    expect(writer.quiz).toHaveBeenCalledTimes(1);

    // Simulate HanziWriter completing the quiz
    const quizArgs = writer.quiz.mock.calls[0][0] as {
      onComplete?: (summary: { character: string; totalMistakes: number }) => void;
    };
    act(() => {
      quizArgs.onComplete?.({ character: '你', totalMistakes: 0 });
    });

    expect(correctSpy).toHaveBeenCalled();
    expect(onRecordPractice).toHaveBeenCalledWith('hsk1-001', true, 12);
    expect(screen.getByText(/Hoàn thành chữ/i)).toBeInTheDocument();

    // Outline toggle
    await user.click(screen.getByRole('button', { name: /Ẩn nét mờ/i }));
    expect(writer.hideOutline).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Hiện nét mờ/i }));
    expect(writer.showOutline).toHaveBeenCalledTimes(1);

    // TTS button
    await user.click(screen.getByRole('button', { name: /Nghe bình thường/i }));
    expect(speakSpy).toHaveBeenCalledWith('你好', 'normal');
    expect(onTtsUnavailable).toHaveBeenCalledTimes(1);
  });

  it('renders offline/retry fallback when onLoadCharDataError fires and retries cleanly (Review Focus #5)', async () => {
    const user = userEvent.setup();
    render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    const opts = lastCreateOptions[0] as { onLoadCharDataError?: (err?: unknown) => void };
    act(() => {
      opts.onLoadCharDataError?.(new Error('Network offline'));
    });

    expect(screen.getByText(/Không tải được dữ liệu nét chữ/i)).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: /Tải lại nét chữ/i });
    await user.click(retryBtn);

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Không tải được dữ liệu nét chữ/i)).not.toBeInTheDocument();
  });

  it('renders offline/retry fallback when HanziWriter.create throws synchronously', () => {
    createMock.mockImplementationOnce(() => {
      throw new Error('SVG init failed');
    });

    render(
      <WritingScreen
        entries={SAMPLE_ENTRIES}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    expect(screen.getByText(/Không tải được dữ liệu nét chữ/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải lại nét chữ/i })).toBeInTheDocument();
  });

  it('paginates word picker at 60 items with Load More button and resets activeCharIndex on level switch', async () => {
    const user = userEvent.setup();
    const manyEntries: VocabEntry[] = Array.from({ length: 75 }, (_, i) => ({
      id: `hsk1-${String(i + 1).padStart(3, '0')}`,
      hanzi: i === 0 ? '你好' : `字${i + 1}`,
      pinyin: `p${i + 1}`,
      pinyinPlain: `p${i + 1}`,
      tones: [1],
      meaningEn: [`meaning ${i + 1}`],
      meaningVi: `nghĩa ${i + 1}`,
      hsk: 1,
    }));

    const { rerender } = render(
      <WritingScreen
        entries={manyEntries}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    // Only first 60 entries rendered initially (entry 61 is hidden behind Load More)
    expect(screen.getByRole('button', { name: /字60/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /字61/ })).not.toBeInTheDocument();

    const loadMoreLabel = t('vi', 'dictionary.loadMore');
    const loadMoreBtn = screen.getByRole('button', { name: new RegExp(`${loadMoreLabel}.*15`, 'i') });
    await user.click(loadMoreBtn);

    expect(screen.getByRole('button', { name: /字75/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(loadMoreLabel, 'i') })).not.toBeInTheDocument();

    // Select second character '好' of '你好' (index 1)
    await user.click(screen.getByRole('button', { name: '好' }));
    expect(createMock).toHaveBeenLastCalledWith(expect.any(HTMLElement), '好', expect.any(Object));

    // Switch entries to a different HSK level with a 2-character word
    const level2Entries: VocabEntry[] = [
      {
        id: 'hsk2-001',
        hanzi: '老师',
        pinyin: 'lǎo shī',
        pinyinPlain: 'lao shi',
        tones: [3, 1],
        meaningEn: ['teacher'],
        meaningVi: 'giáo viên',
        hsk: 2,
      },
    ];

    rerender(
      <WritingScreen
        entries={level2Entries}
        progress={makeProgress()}
        onRecordPractice={vi.fn()}
      />,
    );

    // activeCharIndex must reset to 0 ('老'), not stay at 1 ('师')
    expect(createMock).toHaveBeenLastCalledWith(expect.any(HTMLElement), '老', expect.any(Object));
    expect(screen.getByRole('button', { name: '老' })).toHaveAttribute('aria-pressed', 'true');
  });
});
