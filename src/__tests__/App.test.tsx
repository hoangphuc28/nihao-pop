import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { HskLevel, VocabEntry } from '../data/types';
import { STORAGE_KEY } from '../storage/progressStore';
import { App } from '../App';

const HSK1_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk1-001',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    pinyinPlain: 'ni hao',
    tones: [3, 3],
    meaningEn: ['hello'],
    meaningVi: 'xin chào',
    hanViet: 'NHĨ HẢO',
    radical: '亻',
    pos: ['interjection'],
    hsk: 1,
  },
  {
    id: 'hsk1-002',
    hanzi: '谢谢',
    pinyin: 'xiè xie',
    pinyinPlain: 'xie xie',
    tones: [4, 5],
    meaningEn: ['thank you'],
    meaningVi: 'cảm ơn',
    hanViet: 'TẠ TẠ',
    radical: '讠',
    pos: ['verb'],
    hsk: 1,
  },
  {
    id: 'hsk1-003',
    hanzi: '学习',
    pinyin: 'xué xí',
    pinyinPlain: 'xue xi',
    tones: [2, 2],
    meaningEn: ['to study'],
    meaningVi: 'học tập',
    hanViet: 'HỌC TẬP',
    radical: '子',
    pos: ['verb'],
    hsk: 1,
  },
  {
    id: 'hsk1-004',
    hanzi: '中国',
    pinyin: 'zhōng guó',
    pinyinPlain: 'zhong guo',
    tones: [1, 2],
    meaningEn: ['China'],
    meaningVi: 'Trung Quốc',
    hanViet: 'TRUNG QUỐC',
    radical: '丨',
    pos: ['noun'],
    hsk: 1,
  },
];

const HSK2_ENTRIES: VocabEntry[] = [
  {
    id: 'hsk2-001',
    hanzi: '地铁',
    pinyin: 'dì tiě',
    pinyinPlain: 'di tie',
    tones: [4, 3],
    meaningEn: ['subway'],
    meaningVi: 'tàu điện ngầm',
    hanViet: 'ĐỊA THIẾT',
    radical: '土',
    pos: ['noun'],
    hsk: 2,
  },
  {
    id: 'hsk2-002',
    hanzi: '旅游',
    pinyin: 'lǚ yóu',
    pinyinPlain: 'lu you',
    tones: [3, 2],
    meaningEn: ['travel'],
    meaningVi: 'du lịch',
    hanViet: 'LỮ DU',
    radical: '方',
    pos: ['verb'],
    hsk: 2,
  },
  {
    id: 'hsk2-003',
    hanzi: '准备',
    pinyin: 'zhǔn bèi',
    pinyinPlain: 'zhun bei',
    tones: [3, 4],
    meaningEn: ['prepare'],
    meaningVi: 'chuẩn bị',
    hanViet: 'CHUẨN BỊ',
    radical: '冫',
    pos: ['verb'],
    hsk: 2,
  },
  {
    id: 'hsk2-004',
    hanzi: '咖啡',
    pinyin: 'kā fēi',
    pinyinPlain: 'ka fei',
    tones: [1, 1],
    meaningEn: ['coffee'],
    meaningVi: 'cà phê',
    hanViet: 'CÀ PHÊ',
    radical: '口',
    pos: ['noun'],
    hsk: 2,
  },
];

const loadHskLevelMock = vi.fn(async (level: HskLevel) => {
  if (level === 2) return HSK2_ENTRIES;
  return HSK1_ENTRIES;
});

const loadAllHskLevelsMock = vi.fn(async () => [...HSK1_ENTRIES, ...HSK2_ENTRIES]);

vi.mock('../data/vocabLoader', async () => {
  const actual = await vi.importActual<typeof import('../data/vocabLoader')>('../data/vocabLoader');
  return {
    ...actual,
    loadHskLevel: (level: HskLevel) => loadHskLevelMock(level),
    loadAllHskLevels: () => loadAllHskLevelsMock(),
  };
});

vi.mock('hanzi-writer', () => ({
  default: {
    create: vi.fn(() => ({
      animateCharacter: vi.fn(),
      quiz: vi.fn(),
      cancelQuiz: vi.fn(),
      showOutline: vi.fn(),
      hideOutline: vi.fn(),
    })),
  },
}));

describe('App integration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    loadHskLevelMock.mockClear();
    loadAllHskLevelsMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('lands on HomeScreen first and opens AuthModal from Account icon', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText('Sidebar navigation')).toBeInTheDocument();
      expect(screen.getByText(/Chào mừng đến với NihaoPop/i)).toBeInTheDocument();
    });

    // Clicking the Account / Sign In button opens AuthModal with Google, Facebook, and Email options
    const signInButtons = screen.getAllByRole('button', { name: /Đăng nhập/i });
    fireEvent.click(signInButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /Đăng nhập/i })).toBeInTheDocument();
    });
  });

  it('triggers AuthModal trial prompt silently once guest reaches the free action limit', async () => {
    // Seed 7 prior guest actions so the 8th study rating hits GUEST_TRIAL_LIMIT (8)
    localStorage.setItem('nihaopop_guest_actions_v1', '7');
    render(<App />);

    // Guest trial remaining pill is intentionally hidden (silent tracking)
    expect(screen.queryByText(/lượt thử miễn phí/i)).not.toBeInTheDocument();

    const sidebar = screen.getByLabelText('Sidebar navigation');
    fireEvent.click(within(sidebar).getByRole('button', { name: /Học thẻ/i }));

    await waitFor(() => {
      expect(screen.getByTestId('study-flashcard')).toBeInTheDocument();
    });

    // Flip flashcard and rate "Nhớ"
    fireEvent.click(screen.getByTestId('study-flashcard'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Nhớ/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Nhớ/i }));

    await waitFor(() => {
      expect(screen.getByText(/hoàn thành 8 lượt học thử/i)).toBeInTheDocument();
    });
  });

  it('switches across modes from Home with 1 click', async () => {
    render(<App />);

    await waitFor(() => {
      expect(loadHskLevelMock).toHaveBeenCalledWith(1);
    });

    const sidebar = screen.getByLabelText('Sidebar navigation');

    // Home mode is active by default
    expect(within(sidebar).getByRole('button', { name: /Trang chủ/i })).toHaveAttribute('aria-current', 'page');

    // Switch to Study
    fireEvent.click(within(sidebar).getByRole('button', { name: /Học thẻ/i }));
    await waitFor(() => {
      expect(screen.getByTestId('study-flashcard')).toBeInTheDocument();
    });

    // Switch to Quiz
    fireEvent.click(within(sidebar).getByRole('button', { name: /Trắc nghiệm/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Kiểm tra nhanh/i })).toBeInTheDocument();
    });

    // Switch to Tones
    fireEvent.click(within(sidebar).getByRole('button', { name: /Thanh điệu/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Luyện thanh điệu/i })).toBeInTheDocument();
    });

    // Switch to Writing
    fireEvent.click(within(sidebar).getByRole('button', { name: /Tập viết/i }));
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Tìm chữ Hán để tập viết/i)).toBeInTheDocument();
    });

    // Switch to Dictionary
    fireEvent.click(within(sidebar).getByRole('button', { name: /Từ điển/i }));
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Tìm chữ Hán, Pinyin/i)).toBeInTheDocument();
    });

    // Switch to Community
    fireEvent.click(within(sidebar).getByRole('button', { name: /Cộng đồng/i }));
    await waitFor(() => {
      expect(screen.getByText(/Khám phá Bộ từ Cộng đồng/i)).toBeInTheDocument();
    });
  });

  it('switches HSK 1 -> HSK 2 in 1 click, loads level 2, and updates the active-level Due badge', async () => {
    sessionStorage.setItem('nihaopop_splash_seen', '1');
    const pastDue = Date.now() - 60_000;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        cards: {
          'hsk1-001': {
            status: 'learning',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 1,
            dueAt: pastDue,
            correctCount: 1,
            wrongCount: 0,
          },
          'hsk2-001': {
            status: 'learning',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 1,
            dueAt: pastDue,
            correctCount: 1,
            wrongCount: 0,
          },
          'hsk2-002': {
            status: 'learning',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 1,
            dueAt: pastDue,
            correctCount: 1,
            wrongCount: 0,
          },
        },
        dailyStreak: 2,
        lastStudiedDate: '2026-11-26',
        todayReviewed: 5,
        totalXp: 50,
        preferences: {
          lang: 'vi',
          sfxEnabled: true,
          autoPlayTts: false,
          showPinyin: true,
          toneColors: true,
          activeHskLevel: 1,
          dailyGoal: 20,
        },
      }),
    );

    render(<App />);

    // HSK level strip is hidden on HomeScreen and appears once entering a study mode
    expect(screen.queryByRole('group', { name: 'HSK levels' })).not.toBeInTheDocument();

    const sidebar = screen.getByLabelText('Sidebar navigation');
    fireEvent.click(within(sidebar).getByRole('button', { name: /Học thẻ/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /1 cần ôn/i })).toBeInTheDocument();
    });

    const levelGroup = screen.getByRole('group', { name: 'HSK levels' });
    fireEvent.click(within(levelGroup).getByRole('button', { name: /^HSK 2$/i }));

    await waitFor(() => {
      expect(loadHskLevelMock).toHaveBeenCalledWith(2);
      expect(screen.getByRole('button', { name: /2 cần ôn/i })).toBeInTheDocument();
    });
  });

  it('jumps from Dictionary to WritingScreen with that word selected on 1-click "Tập viết"', async () => {
    sessionStorage.setItem('nihaopop_splash_seen', '1');
    render(<App />);

    await waitFor(() => {
      expect(loadHskLevelMock).toHaveBeenCalledWith(1);
    });

    const sidebar = screen.getByLabelText('Sidebar navigation');
    fireEvent.click(within(sidebar).getByRole('button', { name: /Từ điển/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Tìm chữ Hán, Pinyin/i)).toBeInTheDocument();
    });

    // Search for 学习 and select it
    const searchInput = screen.getByPlaceholderText(/Tìm chữ Hán, Pinyin/i);
    fireEvent.change(searchInput, { target: { value: 'xuexi' } });

    await waitFor(() => {
      expect(screen.getAllByText('学习').length).toBeGreaterThan(0);
    });

    const writeBtn = screen.getByRole('button', { name: /Tập viết chữ này/i });
    fireEvent.click(writeBtn);

    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: /Tập viết/i })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(screen.getByPlaceholderText(/Tìm chữ Hán để tập viết/i)).toBeInTheDocument();
      expect(screen.getByText('xué')).toBeInTheDocument();
    });
  });
});
