import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, VolumeX, X } from 'lucide-react';
import type { HskLevel, StudyMode, VocabEntry } from './data/types';
import { formatHskLabel, loadHskLevel } from './data/vocabLoader';
import { getDueVocabIds, type SrsRating } from './engine/srs';
import {
  loadProgress,
  recordPracticeActivity,
  recordSrsReview,
  saveProgress,
  toggleMastered,
  updatePreferences,
  updateRoadmap,
  type ProgressState,
  type RoadmapGoal,
} from './storage/progressStore';
import {
  mergeProgressStates,
  pullCloudProgress,
  pushCloudProgress,
} from './storage/cloudSync';
import {
  deckToVocabEntries,
  deleteCloudDeck,
  fetchDeckByShareCode,
  listCloudDecks,
  loadLocalTeacherDecks,
  saveLocalTeacherDecks,
  upsertCloudDeck,
  type TeacherDeck,
} from './storage/teacherStore';
import { supabase } from './lib/supabase';
import { soundEngine } from './audio/soundEngine';
import { AuthModal } from './components/AuthModal';
import { Button25D } from './components/Button25D';
import { Card25D } from './components/Card25D';
import { SplashScreen } from './components/SplashScreen';
import { WorkspaceShell, type AuthUserSummary } from './components/WorkspaceShell';
import { StudyScreen } from './features/study/StudyScreen';
import { QuizScreen } from './features/quiz/QuizScreen';
import { TonesScreen } from './features/tones/TonesScreen';
import { WritingScreen } from './features/writing/WritingScreen';
import { DictionaryScreen } from './features/dictionary/DictionaryScreen';
import { RoadmapScreen } from './features/roadmap/RoadmapScreen';
import { TeacherStudioScreen } from './features/teacher/TeacherStudioScreen';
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
  const [hskEntries, setHskEntries] = useState<VocabEntry[]>([]);
  const [loadingLevel, setLoadingLevel] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [writingTarget, setWritingTarget] = useState<VocabEntry | null>(null);
  const [ttsToastVisible, setTtsToastVisible] = useState<boolean>(false);
  const ttsTimerRef = useRef<number | null>(null);

  // Auth & Cloud sync state
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);

  // Teacher Decks & Active Custom Deck state
  const [teacherDecks, setTeacherDecks] = useState<TeacherDeck[]>(() => loadLocalTeacherDecks());
  const [activeCustomDeck, setActiveCustomDeck] = useState<TeacherDeck | null>(null);

  const activeLevel = progress.preferences.activeHskLevel;
  const { lang, sfxEnabled } = progress.preferences;

  const activeEntries = useMemo(
    () => (activeCustomDeck ? deckToVocabEntries(activeCustomDeck) : hskEntries),
    [activeCustomDeck, hskEntries],
  );

  // Keep soundEngine synchronized with user preference
  useEffect(() => {
    soundEngine.setEnabled(sfxEnabled);
  }, [sfxEnabled]);

  // Persist progress locally whenever it changes, and debounce push to Supabase when signed in
  useEffect(() => {
    saveProgress(progress);
    if (!user) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      setSyncing(true);
      void pushCloudProgress(user.id, progress, {
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      }).finally(() => setSyncing(false));
    }, 1200);
  }, [progress, user]);

  // Supabase Auth session listener & initial cloud merge
  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const handleSessionUser = async (
      rawUser: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null,
    ) => {
      if (!active) return;
      if (!rawUser) {
        setUser(null);
        return;
      }
      const summary: AuthUserSummary = {
        id: rawUser.id,
        email: rawUser.email,
        displayName:
          typeof rawUser.user_metadata?.full_name === 'string'
            ? rawUser.user_metadata.full_name
            : typeof rawUser.user_metadata?.name === 'string'
              ? rawUser.user_metadata.name
              : rawUser.email?.split('@')[0],
        avatarUrl:
          typeof rawUser.user_metadata?.avatar_url === 'string'
            ? rawUser.user_metadata.avatar_url
            : undefined,
      };
      setUser(summary);
      setAuthModalOpen(false);
      setSyncing(true);

      const [remoteProgress, cloudDecks] = await Promise.all([
        pullCloudProgress(rawUser.id),
        listCloudDecks(rawUser.id),
      ]);

      if (!active) return;
      if (remoteProgress) {
        setProgress((local) => {
          const merged = mergeProgressStates(local, remoteProgress);
          saveProgress(merged);
          return merged;
        });
      }
      if (cloudDecks.length > 0) {
        setTeacherDecks((localDecks) => {
          const byId = new Map(localDecks.map((d) => [d.id, d]));
          for (const cd of cloudDecks) byId.set(cd.id, cd);
          const merged = Array.from(byId.values());
          saveLocalTeacherDecks(merged);
          return merged;
        });
      }
      setSyncing(false);
    };

    void supabase.auth.getSession().then(({ data }) => {
      void handleSessionUser(data.session?.user ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void handleSessionUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Support URL deep-link /?deck=NP-XXXXXX for students joining a teacher deck directly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('deck');
    if (!code) return;
    void fetchDeckByShareCode(code).then((found) => {
      if (found) {
        setSplashDismissed(true);
        writeSplashSeen();
        setActiveCustomDeck(found);
        setActiveMode('study');
      }
    });
  }, []);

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
          setHskEntries(data);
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

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (ttsTimerRef.current !== null) {
        window.clearTimeout(ttsTimerRef.current);
      }
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const dueCount = useMemo(
    () => getDueVocabIds(activeEntries, progress.cards).length,
    [activeEntries, progress.cards],
  );

  const handleSplashStart = useCallback(() => {
    writeSplashSeen();
    soundEngine.playPop();
    setSplashDismissed(true);
  }, []);

  const handleSelectLevel = useCallback((level: HskLevel) => {
    setActiveCustomDeck(null);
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

  const handleUpdateRoadmap = useCallback((patch: Partial<RoadmapGoal>) => {
    setProgress((prev) => updateRoadmap(prev, patch));
  }, []);

  const handleJumpToLevel = useCallback((level: HskLevel) => {
    setActiveCustomDeck(null);
    setProgress((prev) => updatePreferences(prev, { activeHskLevel: level }));
    setActiveMode('study');
  }, []);

  const handleJumpToWriting = useCallback((entry: VocabEntry) => {
    setWritingTarget(entry);
    setActiveMode('writing');
  }, []);

  const handleSaveTeacherDeck = useCallback(
    (deck: TeacherDeck) => {
      setTeacherDecks((prev) => {
        const exists = prev.some((d) => d.id === deck.id);
        const next = exists ? prev.map((d) => (d.id === deck.id ? deck : d)) : [deck, ...prev];
        saveLocalTeacherDecks(next);
        return next;
      });
      if (user) {
        void upsertCloudDeck(user.id, deck);
      }
    },
    [user],
  );

  const handleDeleteTeacherDeck = useCallback(
    (deckId: string) => {
      setTeacherDecks((prev) => {
        const next = prev.filter((d) => d.id !== deckId);
        saveLocalTeacherDecks(next);
        return next;
      });
      if (activeCustomDeck?.id === deckId) {
        setActiveCustomDeck(null);
      }
      if (user) {
        void deleteCloudDeck(deckId);
      }
    },
    [activeCustomDeck, user],
  );

  const handleStudyTeacherDeck = useCallback((deck: TeacherDeck) => {
    setActiveCustomDeck(deck);
    setWritingTarget(null);
    setActiveMode('study');
  }, []);

  const handleSignOut = useCallback(() => {
    if (!supabase) return;
    void supabase.auth.signOut();
    setUser(null);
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

  const isVocabMode =
    activeMode === 'study' ||
    activeMode === 'quiz' ||
    activeMode === 'tones' ||
    activeMode === 'writing' ||
    activeMode === 'dictionary';

  return (
    <WorkspaceShell
      activeMode={activeMode}
      activeLevel={activeLevel}
      dueCount={dueCount}
      progress={progress}
      user={user}
      syncing={syncing}
      activeCustomDeckTitle={activeCustomDeck?.title ?? null}
      onSelectMode={setActiveMode}
      onSelectLevel={handleSelectLevel}
      onToggleLang={handleToggleLang}
      onToggleSfx={handleToggleSfx}
      onOpenAuth={() => setAuthModalOpen(true)}
      onSignOut={handleSignOut}
      onExitCustomDeck={() => setActiveCustomDeck(null)}
    >
      {authModalOpen && <AuthModal lang={lang} onClose={() => setAuthModalOpen(false)} />}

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

      {activeMode === 'roadmap' ? (
        <RoadmapScreen
          progress={progress}
          onUpdateRoadmap={handleUpdateRoadmap}
          onJumpToLevel={handleJumpToLevel}
        />
      ) : activeMode === 'teacher' ? (
        <TeacherStudioScreen
          lang={lang}
          decks={teacherDecks}
          isSignedIn={Boolean(user)}
          onSaveDeck={handleSaveTeacherDeck}
          onDeleteDeck={handleDeleteTeacherDeck}
          onStudyDeck={handleStudyTeacherDeck}
        />
      ) : !activeCustomDeck && isVocabMode && loadingLevel ? (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <Card25D className="px-8 py-7 flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-[#FF7A59] animate-spin" aria-hidden="true" />
            <p className="font-display font-bold text-lg text-slate-700">
              {t(lang, 'app.loadingLevel', { level: formatHskLabel(activeLevel) })}
            </p>
          </Card25D>
        </div>
      ) : !activeCustomDeck && isVocabMode && loadError ? (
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
              entries={activeEntries}
              progress={progress}
              onRateCard={handleRateCard}
              onJumpToWriting={handleJumpToWriting}
              onToggleShowPinyin={handleToggleShowPinyin}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'quiz' && (
            <QuizScreen
              entries={activeEntries}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'tones' && (
            <TonesScreen
              entries={activeEntries}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'writing' && (
            <WritingScreen
              entries={activeEntries}
              initialEntry={writingTarget}
              progress={progress}
              onRecordPractice={handleRecordPractice}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'dictionary' && (
            <DictionaryScreen
              activeLevel={activeLevel}
              entries={activeEntries}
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
