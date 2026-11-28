const YOUDAO_TTS_BASE = 'https://dict.youdao.com/dictvoice';
const AUDIO_CACHE_LIMIT = 80;

const audioCache = new Map<string, HTMLAudioElement>();
let activeAudio: HTMLAudioElement | null = null;

function isJsdomEnvironment(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return null;
  }
  return window.speechSynthesis;
}

function normalizeLang(lang: string): string {
  return lang.replace(/_/g, '-').toLowerCase();
}

function getSafeVoices(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  if (typeof synth.getVoices !== 'function') {
    return [];
  }
  try {
    return synth.getVoices() ?? [];
  } catch {
    return [];
  }
}

function scoreChineseVoice(voice: SpeechSynthesisVoice): number {
  const normLang = normalizeLang(voice.lang || '');
  if (!normLang.startsWith('zh')) return -1;

  let score = 0;
  if (normLang === 'zh-cn') score += 40;
  else if (normLang.startsWith('zh-cn') || normLang.startsWith('zh-hans')) score += 30;
  else score += 10;

  const name = (voice.name || '').toLowerCase();
  // Strongly prefer natural neural voices over robotic legacy desktop voices
  if (name.includes('natural') || name.includes('online')) score += 60;
  if (name.includes('xiaoxiao') || name.includes('xiaoyi') || name.includes('yunxi')) score += 50;
  if (name.includes('google') && (name.includes('普通话') || name.includes('mandarin') || normLang === 'zh-cn')) {
    score += 45;
  }
  if (name.includes('tingting') || name.includes('meijia') || name.includes('yating')) score += 35;
  if (name.includes('huihui') || name.includes('kangkang')) score -= 10;

  return score;
}

function findChineseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const s = scoreChineseVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }

  return best;
}

function speakViaSpeechSynthesis(text: string, speed: 'normal' | 'slow'): boolean {
  const synth = getSpeechSynthesis();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    return false;
  }

  const voices = getSafeVoices(synth);
  const matchedVoice = findChineseVoice(voices);
  if (voices.length > 0 && !matchedVoice) {
    return false;
  }

  try {
    if (typeof synth.cancel === 'function') {
      synth.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = speed === 'slow' ? 0.65 : 1.0;
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

function stopActiveAudio(): void {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Safe no-op
    }
    activeAudio = null;
  }
}

function getOrCreateCachedAudio(text: string): HTMLAudioElement {
  const cached = audioCache.get(text);
  if (cached) {
    // Refresh LRU order
    audioCache.delete(text);
    audioCache.set(text, cached);
    return cached;
  }

  const url = `${YOUDAO_TTS_BASE}?audio=${encodeURIComponent(text)}&le=zh`;
  const audio = new Audio(url);
  audio.preload = 'auto';

  if (audioCache.size >= AUDIO_CACHE_LIMIT) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(text, audio);
  return audio;
}

export const ttsEngine = {
  isChineseVoiceAvailable(): boolean {
    if (!isJsdomEnvironment() && typeof Audio !== 'undefined') {
      return true;
    }
    const synth = getSpeechSynthesis();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    const voices = getSafeVoices(synth);
    if (voices.length === 0) {
      return true;
    }
    return findChineseVoice(voices) !== null;
  },

  stopSpeaking(): void {
    stopActiveAudio();
    const synth = getSpeechSynthesis();
    if (!synth || typeof synth.cancel !== 'function') {
      return;
    }
    try {
      synth.cancel();
    } catch {
      // Safe no-op
    }
  },

  speakChinese(text: string, speed: 'normal' | 'slow' = 'normal'): boolean {
    const clean = text.trim();
    if (!clean) {
      return false;
    }

    stopActiveAudio();

    // In real browsers, prefer crisp native Mandarin MP3 audio (Youdao neural/dictionary voice)
    // with automatic silent fallback to the best available zh-CN Web Speech voice if offline.
    if (!isJsdomEnvironment() && typeof Audio !== 'undefined') {
      try {
        const audio = getOrCreateCachedAudio(clean);
        audio.currentTime = 0;
        audio.playbackRate = speed === 'slow' ? 0.68 : 1.0;
        activeAudio = audio;

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          void playPromise.catch(() => {
            if (activeAudio === audio) {
              activeAudio = null;
            }
            speakViaSpeechSynthesis(clean, speed);
          });
        }
        return true;
      } catch {
        return speakViaSpeechSynthesis(clean, speed);
      }
    }

    return speakViaSpeechSynthesis(clean, speed);
  },
};
