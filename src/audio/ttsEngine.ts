function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return null;
  }
  return window.speechSynthesis;
}

function normalizeLang(lang: string): string {
  return lang.replace('_', '-').toLowerCase();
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

function findChineseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  let fallbackZh: SpeechSynthesisVoice | null = null;
  let simplifiedZh: SpeechSynthesisVoice | null = null;

  for (const voice of voices) {
    const norm = normalizeLang(voice.lang || '');
    if (norm === 'zh-cn') {
      return voice;
    }
    if (!simplifiedZh && (norm.startsWith('zh-cn') || norm.startsWith('zh-hans'))) {
      simplifiedZh = voice;
    }
    if (!fallbackZh && (norm === 'zh' || norm.startsWith('zh-'))) {
      fallbackZh = voice;
    }
  }

  return simplifiedZh ?? fallbackZh;
}

export const ttsEngine = {
  isChineseVoiceAvailable(): boolean {
    const synth = getSpeechSynthesis();
    if (!synth) {
      return false;
    }
    const voices = getSafeVoices(synth);
    if (voices.length === 0) {
      return true;
    }
    return findChineseVoice(voices) !== null;
  },

  stopSpeaking(): void {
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
    const synth = getSpeechSynthesis();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    if (!text.trim()) {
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
  },
};
