import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../i18n';
import viJson from '../../i18n/vi.json';
import enJson from '../../i18n/en.json';
import { soundEngine } from '../soundEngine';
import { ttsEngine } from '../ttsEngine';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return flattenKeys(value as Record<string, unknown>, full);
    }
    return [full];
  });
}

describe('i18n t()', () => {
  it('returns localized strings for vi and en', () => {
    const viStudy = t('vi', 'nav.study');
    const enStudy = t('en', 'nav.study');

    expect(viStudy).toBeTruthy();
    expect(enStudy).toBeTruthy();
    expect(viStudy).not.toBe('nav.study');
    expect(enStudy).not.toBe('nav.study');
    expect(viStudy).not.toBe(enStudy);
  });

  it('interpolates variables like {count}', () => {
    const viResults = t('vi', 'dictionary.resultsCount', { count: 42 });
    const enResults = t('en', 'dictionary.resultsCount', { count: 42 });

    expect(viResults).toContain('42');
    expect(viResults).not.toContain('{count}');
    expect(enResults).toContain('42');
    expect(enResults).not.toContain('{count}');
  });

  it('falls back to the key for unknown keys', () => {
    expect(t('vi', 'unknown.missing.key')).toBe('unknown.missing.key');
    expect(t('en', 'nav.nonExistent')).toBe('nav.nonExistent');
  });

  it('has complete key parity between vi.json and en.json covering all sections', () => {
    const viKeys = flattenKeys(viJson).sort();
    const enKeys = flattenKeys(enJson).sort();
    expect(viKeys).toEqual(enKeys);

    const requiredKeys = [
      'app.title', 'app.tagline', 'app.ttsUnavailable', 'app.loadingLevel', 'app.loadError', 'app.retry',
      'nav.study', 'nav.quiz', 'nav.tones', 'nav.writing', 'nav.dictionary', 'nav.hskLevel', 'nav.dueBadge', 'nav.streakDays', 'nav.dailyGoal', 'nav.soundOn', 'nav.soundOff',
      'study.dueToday', 'study.unitDeck', 'study.showPinyin', 'study.hidePinyin', 'study.listenNormal', 'study.listenSlow', 'study.tapToFlip', 'study.hanViet', 'study.radical', 'study.practiceWriting', 'study.again', 'study.good', 'study.easy', 'study.allCaughtUp', 'study.allCaughtUpDesc', 'study.studyUnit1', 'study.shortcutsHint', 'study.cardProgress',
      'quiz.quickQuiz', 'quiz.popMatch', 'quiz.combo', 'quiz.questionProgress', 'quiz.roundComplete', 'quiz.accuracy', 'quiz.xpEarned', 'quiz.playAgain', 'quiz.pairsMatched', 'quiz.matchComplete', 'quiz.hanziToMeaning', 'quiz.meaningToHanzi', 'quiz.pinyinToHanzi',
      'tones.toneTrainer', 'tones.listeningQuiz', 'tones.listenPrompt', 'tones.tone1', 'tones.tone2', 'tones.tone3', 'tones.tone4', 'tones.clear', 'tones.check', 'tones.correctTone', 'tones.wrongTone', 'tones.next', 'tones.noEligibleWords',
      'writing.searchWords', 'writing.animate', 'writing.quiz', 'writing.showOutline', 'writing.hideOutline', 'writing.strokesDone', 'writing.charComplete', 'writing.offlineFallback', 'writing.retryLoad', 'writing.selectWord',
      'dictionary.searchPlaceholder', 'dictionary.currentHsk', 'dictionary.allHsk', 'dictionary.all', 'dictionary.new', 'dictionary.learning', 'dictionary.mastered', 'dictionary.resultsCount', 'dictionary.loadMore', 'dictionary.markMastered', 'dictionary.unmarkMastered', 'dictionary.noResults', 'dictionary.selectEntry',
    ];
    for (const key of requiredKeys) {
      expect(t('vi', key)).not.toBe(key);
      expect(t('en', key)).not.toBe(key);
    }
  });
});

describe('soundEngine', () => {
  const originalAudioContext = window.AudioContext;
  const originalWebkitAudioContext = (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;

  beforeEach(() => {
    soundEngine.setEnabled(true);
  });

  afterEach(() => {
    if (originalAudioContext === undefined) {
      delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    } else {
      window.AudioContext = originalAudioContext;
    }
    if (originalWebkitAudioContext === undefined) {
      delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
    } else {
      (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext = originalWebkitAudioContext;
    }
    vi.restoreAllMocks();
  });

  it('is a safe no-op when AudioContext is absent', () => {
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;

    expect(() => {
      soundEngine.playPop();
      soundEngine.playFlip();
      soundEngine.playCorrect(2);
      soundEngine.playWrong();
      soundEngine.playVictory();
    }).not.toThrow();
  });

  it('toggles enabled state and is a safe no-op when disabled', () => {
    const createOscillator = vi.fn();
    const mockCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      createOscillator,
      createGain: vi.fn(),
    };
    window.AudioContext = vi.fn(function () {
      return mockCtx;
    }) as unknown as typeof AudioContext;

    expect(soundEngine.isEnabled()).toBe(true);
    soundEngine.setEnabled(false);
    expect(soundEngine.isEnabled()).toBe(false);

    expect(() => {
      soundEngine.playPop();
      soundEngine.playFlip();
      soundEngine.playCorrect(2);
      soundEngine.playWrong();
      soundEngine.playVictory();
    }).not.toThrow();

    expect(createOscillator).not.toHaveBeenCalled();
  });

  it('synthesizes Web Audio tones when enabled and AudioContext is available', () => {
    const mockOsc = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    const mockGain = {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const mockCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      createOscillator: vi.fn(() => mockOsc),
      createGain: vi.fn(() => mockGain),
    };
    window.AudioContext = vi.fn(function () {
      return mockCtx;
    }) as unknown as typeof AudioContext;

    soundEngine.playPop();
    soundEngine.playFlip();
    soundEngine.playCorrect(3);
    soundEngine.playWrong();
    soundEngine.playVictory();

    expect(mockCtx.createOscillator).toHaveBeenCalled();
    expect(mockCtx.createGain).toHaveBeenCalled();
    expect(mockOsc.start).toHaveBeenCalled();
    expect(mockOsc.stop).toHaveBeenCalled();
  });
});

describe('ttsEngine', () => {
  const originalSpeechSynthesis = window.speechSynthesis;
  const originalUtterance = window.SpeechSynthesisUtterance;

  class MockSpeechSynthesisUtterance {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    voice: SpeechSynthesisVoice | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  beforeEach(() => {
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      MockSpeechSynthesisUtterance;
  });

  afterEach(() => {
    if (originalSpeechSynthesis === undefined) {
      delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
    } else {
      Object.defineProperty(window, 'speechSynthesis', {
        value: originalSpeechSynthesis,
        configurable: true,
        writable: true,
      });
    }
    if (originalUtterance === undefined) {
      delete (window as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    } else {
      (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
        originalUtterance;
    }
    vi.restoreAllMocks();
  });

  it('calls speechSynthesis.speak with lang = zh-CN and rate = 0.65 for slow and 1.0 for normal', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    const zhVoice = { lang: 'zh-CN', name: 'Ting-Ting' } as SpeechSynthesisVoice;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak,
        cancel,
        getVoices: vi.fn(() => [zhVoice]),
      },
      configurable: true,
      writable: true,
    });

    expect(ttsEngine.isChineseVoiceAvailable()).toBe(true);

    const okSlow = ttsEngine.speakChinese('你好', 'slow');
    expect(okSlow).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);
    const slowUtterance = speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    expect(slowUtterance.text).toBe('你好');
    expect(slowUtterance.lang).toBe('zh-CN');
    expect(slowUtterance.rate).toBe(0.65);
    expect(slowUtterance.voice).toBe(zhVoice);

    const okNormal = ttsEngine.speakChinese('谢谢', 'normal');
    expect(okNormal).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(speak).toHaveBeenCalledTimes(2);
    const normalUtterance = speak.mock.calls[1][0] as MockSpeechSynthesisUtterance;
    expect(normalUtterance.lang).toBe('zh-CN');
    expect(normalUtterance.rate).toBe(1.0);
  });

  it('still speaks with lang = zh-CN and returns true when getVoices() is empty', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak,
        cancel,
        getVoices: vi.fn(() => []),
      },
      configurable: true,
      writable: true,
    });

    expect(ttsEngine.isChineseVoiceAvailable()).toBe(true);
    expect(ttsEngine.speakChinese('你好')).toBe(true);
    expect(speak).toHaveBeenCalledTimes(1);
    const utterance = speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    expect(utterance.lang).toBe('zh-CN');
    expect(utterance.rate).toBe(1.0);
  });

  it('returns false without throwing when window.speechSynthesis is undefined', () => {
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;

    expect(ttsEngine.isChineseVoiceAvailable()).toBe(false);
    expect(() => ttsEngine.stopSpeaking()).not.toThrow();
    expect(ttsEngine.speakChinese('你好')).toBe(false);
  });

  it('returns false without throwing when getVoices() returns only non-Chinese voices', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak,
        cancel,
        getVoices: vi.fn(() => [
          { lang: 'en-US', name: 'Samantha' } as SpeechSynthesisVoice,
          { lang: 'vi-VN', name: 'Linh' } as SpeechSynthesisVoice,
        ]),
      },
      configurable: true,
      writable: true,
    });

    expect(ttsEngine.isChineseVoiceAvailable()).toBe(false);
    expect(ttsEngine.speakChinese('你好')).toBe(false);
    expect(speak).not.toHaveBeenCalled();
  });

  it('stopSpeaking cancels safely when speechSynthesis exists', () => {
    const cancel = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak: vi.fn(),
        cancel,
        getVoices: vi.fn(() => []),
      },
      configurable: true,
      writable: true,
    });

    ttsEngine.stopSpeaking();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('matches zh_CN underscore voice tags as well', () => {
    const speak = vi.fn();
    const zhUnderscoreVoice = { lang: 'zh_CN', name: 'Mandarin' } as SpeechSynthesisVoice;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak,
        cancel: vi.fn(),
        getVoices: vi.fn(() => [zhUnderscoreVoice]),
      },
      configurable: true,
      writable: true,
    });

    expect(ttsEngine.isChineseVoiceAvailable()).toBe(true);
    expect(ttsEngine.speakChinese('早上好')).toBe(true);
    const utterance = speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    expect(utterance.voice).toBe(zhUnderscoreVoice);
  });
});
