type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext
  );
}

let enabled = true;
let cachedContext: AudioContext | null = null;
let cachedCtor: AudioContextConstructor | undefined;

function getContext(): AudioContext | null {
  if (!enabled) {
    return null;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    return null;
  }
  if (!cachedContext || cachedCtor !== Ctor) {
    try {
      cachedContext = new Ctor();
      cachedCtor = Ctor;
    } catch {
      return null;
    }
  }
  if (cachedContext.state === 'suspended' && typeof cachedContext.resume === 'function') {
    void cachedContext.resume().catch(() => {});
  }
  return cachedContext;
}

function playTone(
  ctx: AudioContext,
  options: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startOffset?: number;
    duration: number;
    peakGain: number;
  },
): void {
  const startTime = ctx.currentTime + (options.startOffset ?? 0);
  const stopTime = startTime + options.duration;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = options.type;
  osc.frequency.setValueAtTime(options.startFreq, startTime);
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(options.endFreq, 1), stopTime);
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(options.peakGain, startTime + Math.min(0.015, options.duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(stopTime);
}

export const soundEngine = {
  setEnabled(v: boolean): void {
    enabled = Boolean(v);
  },

  isEnabled(): boolean {
    return enabled;
  },

  playPop(): void {
    const ctx = getContext();
    if (!ctx) return;
    try {
      playTone(ctx, {
        type: 'sine',
        startFreq: 520,
        endFreq: 920,
        duration: 0.075,
        peakGain: 0.14,
      });
    } catch {
      // Safe no-op when audio synthesis fails
    }
  },

  playFlip(): void {
    const ctx = getContext();
    if (!ctx) return;
    try {
      playTone(ctx, {
        type: 'triangle',
        startFreq: 280,
        endFreq: 460,
        duration: 0.085,
        peakGain: 0.1,
      });
    } catch {
      // Safe no-op when audio synthesis fails
    }
  },

  playCorrect(streak = 0): void {
    const ctx = getContext();
    if (!ctx) return;
    try {
      const clampedStreak = Math.min(Math.max(streak, 0), 8);
      const semitoneBoost = Math.pow(2, clampedStreak / 12);
      playTone(ctx, {
        type: 'sine',
        startFreq: 523.25 * semitoneBoost,
        duration: 0.1,
        peakGain: 0.14,
      });
      playTone(ctx, {
        type: 'sine',
        startFreq: 659.25 * semitoneBoost,
        startOffset: 0.07,
        duration: 0.16,
        peakGain: 0.15,
      });
    } catch {
      // Safe no-op when audio synthesis fails
    }
  },

  playWrong(): void {
    const ctx = getContext();
    if (!ctx) return;
    try {
      playTone(ctx, {
        type: 'triangle',
        startFreq: 220,
        endFreq: 155,
        duration: 0.18,
        peakGain: 0.13,
      });
    } catch {
      // Safe no-op when audio synthesis fails
    }
  },

  playVictory(): void {
    const ctx = getContext();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'sine',
          startFreq: freq,
          startOffset: idx * 0.08,
          duration: idx === notes.length - 1 ? 0.28 : 0.13,
          peakGain: 0.14,
        });
      });
    } catch {
      // Safe no-op when audio synthesis fails
    }
  },
};
