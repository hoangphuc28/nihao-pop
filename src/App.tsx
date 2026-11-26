import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, VolumeX, X } from 'lucide-react';
import type { HskLevel, StudyMode, VocabEntry } from './data/types';
import { loadHskLevel } from './data/vocabLoader';
import { getDueVocabIds, type SrsRating } from './engine/srs';
import {
  loadProgress,
  recordPracticeActivity,
  recordSrsReview,
  saveProgress,
  toggleMastered,
  updatePreferences,
  type ProgressState,
} from './storage/progressStore';
import { soundEngine } from './audio/soundEngine';
import { Button25D } from './components/Button25D';
import { Card25D } from './components/Card25D';
import { SplashScreen } from './components/SplashScreen';
import { WorkspaceShell } from './components/WorkspaceShell';
import { StudyScreen } from './features/study/StudyScreen';
import { QuizScreen } from './features/quiz/QuizScreen';
import { TonesScreen } from './features/tones/TonesScreen';
import { WritingScreen } from './features/writing/WritingScreen';
import { DictionaryScreen } from './features/dictionary/DictionaryScreen';
import { t } from './i18n';

const SPLASH_SEEN_KEY = 'nihaopop_splash_seen';

function readSplashSeen(): boolean {
  try {
    return sessionStorage.getItem(SPLASH_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSplashSeen(): void {
  try {
    sessionStorage.setItem(SPLASH_SEEN_KEY, '1');
  } catch {
    // Safe no-op in restricted storage environments
  }
}

export function App(): React.JSX.Element {
  const [splashDismissed, setSplashDismissed] = useState<boolean>(() => readSplashSeen());
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [activeMode, setActiveMode] = useState<StudyMode>('study');
  const [entries, setEntries] = useState<VocabEntry[]>([]);
  const [loadingLevel, setLoadingLevel] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [writingTarget, setWritingTarget] = useState<VocabEntry | null>(null);
  const [ttsToastVisible, setTtsToastVisible] = useState<boolean>(false);
  const ttsTimerRef = useRef<number | null>(null);

  const activeLevel = progress.preferences.activeHskLevel;
  const { lang, sfxEnabled } = progress.preferences;

  // Keep soundEngine synchronized with user preference
  useEffect(() => {
    soundEngine.setEnabled(sfxEnabled);
  }, [sfxEnabled]);

  // Persist progress whenever it changes
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Load active HSK level vocabulary
  useEffect(() => {
    if (!splashDismissed) {
      return;
    }

    let cancelled = false;
    setLoadingLevel(true);
    setLoadError(false);

    loadHskLevel(activeLevel)
      .then((data) => {
        if (!cancelled) {
          setEntries(data);
          setLoadingLevel(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setLoadingLevel(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeLevel, reloadNonce, splashDismissed]);

  // Cleanup toast timeout on unmount
  useEffect(() => {
    return () => {
      if (ttsTimerRef.current !== null) {
        window.clearTimeout(ttsTimerRef.current);
      }
    };
  }, []);

  const dueCount = useMemo(
    () => getDueVocabIds(entries, progress.cards).length,
    [entries, progress.cards],
  );

  const handleSplashStart = useCallback(() => {
    writeSplashSeen();
    soundEngine.playPop();
    setSplashDismissed(true);
  }, []);

  const handleSelectLevel = useCallback((level: HskLevel) => {
    setWritingTarget(null);
    setProgress((prev) => updatePreferences(prev, { activeHskLevel: level }));
  }, []);

  const handleToggleLang = useCallback(() => {
    setProgress((prev) =>
      updatePreferences(prev, { lang: prev.preferences.lang === 'vi' ? 'en' : 'vi' }),
    );
  }, []);

  const handleToggleSfx = useCallback(() => {
    const nextEnabled = !progress.preferences.sfxEnabled;
    soundEngine.setEnabled(nextEnabled);
    if (nextEnabled) {
      soundEngine.playPop();
    }
    setProgress((prev) => updatePreferences(prev, { sfxEnabled: nextEnabled }));
  }, [progress.preferences.sfxEnabled]);

  const handleToggleShowPinyin = useCallback(() => {
    setProgress((prev) =>
      updatePreferences(prev, { showPinyin: !prev.preferences.showPinyin }),
    );
  }, []);

  const handleRateCard = useCallback((vocabId: string, rating: SrsRating) => {
    setProgress((prev) => recordSrsReview(prev, vocabId, rating));
  }, []);

  const handleRecordPractice = useCallback(
    (vocabId: string, correct: boolean, xpDelta?: number) => {
      setProgress((prev) => recordPracticeActivity(prev, vocabId, correct, xpDelta));
    },
    [],
  );

  const handleToggleMastered = useCallback((vocabId: string) => {
    setProgress((prev) => toggleMastered(prev, vocabId));
  }, []);

  const handleJumpToWriting = useCallback((entry: VocabEntry) => {
    setWritingTarget(entry);
    setActiveMode('writing');
  }, []);

  const handleTtsUnavailable = useCallback(() => {
    setTtsToastVisible(true);
    if (ttsTimerRef.current !== null) {
      window.clearTimeout(ttsTimerRef.current);
    }
    ttsTimerRef.current = window.setTimeout(() => {
      setTtsToastVisible(false);
    }, 4500);
  }, []);

  if (!splashDismissed) {
    return <SplashScreen lang={lang} onStart={handleSplashStart} />;
  }

  return (
    <WorkspaceShell
      activeMode={activeMode}
      activeLevel={activeLevel}
      dueCount={dueCount}
      progress={progress}
      onSelectMode={setActiveMode}
      onSelectLevel={handleSelectLevel}
      onToggleLang={handleToggleLang}
      onToggleSfx={handleToggleSfx}
    >
      {/* Non-blocking TTS unavailable banner */}
      {ttsToastVisible && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 z-40 max-w-sm rounded-2xl bg-[#1E293B] text-white px-4 py-3 shadow-lg border-2 border-slate-700 flex items-center gap-3"
        >
          <VolumeX className="w-5 h-5 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <p className="text-xs sm:text-sm font-bold leading-snug">
            {t(lang, 'app.ttsUnavailable')}
          </p>
          <button
            type="button"
            onClick={() => setTtsToastVisible(false)}
            aria-label="Dismiss"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadingLevel ? (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <Card25D className="px-8 py-7 flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-[#FF7A59] animate-spin" aria-hidden="true" />
            <p className="font-display font-bold text-lg text-slate-700">
              {t(lang, 'app.loadingLevel', { level: activeLevel })}
            </p>
          </Card25D>
        </div>
      ) : loadError ? (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <Card25D className="px-8 py-7 max-w-md flex flex-col items-center gap-4 text-center">
            <AlertCircle className="w-10 h-10 text-[#EF4444]" aria-hidden="true" />
            <p className="font-bold text-base text-slate-700">
              {t(lang, 'app.loadError')}
            </p>
            <Button25D
              color="coral"
              size="md"
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>{t(lang, 'app.retry')}</span>
            </Button25D>
          </Card25D>
        </div>
      ) : (
        <>
          {activeMode === 'study' && (
            <StudyScreen
              entries={entries}
              progress={progress}
              onRateCard={handleRateCard}
              onJumpToWriting={handleJumpToWriting}
              onToggleShowPinyin={handleToggleShowPinyin}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'quiz' && (
            <QuizScreen
              entries={entries}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'tones' && (
            <TonesScreen
              entries={entries}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'writing' && (
            <WritingScreen
              entries={entries}
              initialEntry={writingTarget}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'dictionary' && (
            <DictionaryScreen
              activeLevel={activeLevel}
              entries={entries}
              progress={progress}
              onToggleMastered={handleToggleMastered}
              onJumpToWriting={handleJumpToWriting}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
        </>
      )}
    </WorkspaceShell>
  );
}

export default App;
