import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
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
  type UserPreferences,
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
  generateUuid,
  getDeckFolders,
  isValidUuid,
  listCloudDecks,
  loadLocalFolders,
  loadLocalTeacherDecks,
  saveLocalFolders,
  saveLocalTeacherDecks,
  upsertCloudDeck,
  type TeacherDeck,
} from './storage/teacherStore';
import { supabase } from './lib/supabase';
import { soundEngine } from './audio/soundEngine';
import { AccountModal } from './components/AccountModal';
import { AuthModal } from './components/AuthModal';
import { Button25D } from './components/Button25D';
import { Card25D } from './components/Card25D';
import { WorkspaceShell, type AuthUserSummary } from './components/WorkspaceShell';
import { HomeScreen } from './features/home/HomeScreen';
import { StudyScreen } from './features/study/StudyScreen';
import { QuizScreen } from './features/quiz/QuizScreen';
import { TonesScreen } from './features/tones/TonesScreen';
import { WritingScreen } from './features/writing/WritingScreen';
import { DialogueScreen } from './features/dialogue/DialogueScreen';
import { DictionaryScreen } from './features/dictionary/DictionaryScreen';
import { RoadmapScreen } from './features/roadmap/RoadmapScreen';
import { TeacherStudioScreen } from './features/teacher/TeacherStudioScreen';
import { CommunityDecksScreen } from './features/community/CommunityDecksScreen';
import { AdminScreen } from './features/admin/AdminScreen';
import { t } from './i18n';

export const GUEST_TRIAL_LIMIT = 8;
const GUEST_ACTIONS_KEY = 'nihaopop_guest_actions_v1';

function readGuestActions(): number {
  try {
    const raw = localStorage.getItem(GUEST_ACTIONS_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeGuestActions(count: number): void {
  try {
    localStorage.setItem(GUEST_ACTIONS_KEY, String(count));
  } catch {
    // Safe no-op in restricted storage environments
  }
}

export function App(): React.JSX.Element {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/admin',
  );
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [activeMode, setActiveMode] = useState<StudyMode>('home');
  const [hskEntries, setHskEntries] = useState<VocabEntry[]>([]);
  const [loadingLevel, setLoadingLevel] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [writingTarget, setWritingTarget] = useState<VocabEntry | null>(null);
  const [ttsToastVisible, setTtsToastVisible] = useState<boolean>(false);
  const ttsTimerRef = useRef<number | null>(null);

  // Auth, Account & Guest Trial state
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [trialGateTriggered, setTrialGateTriggered] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [, setGuestActions] = useState<number>(() => readGuestActions());
  const [syncing, setSyncing] = useState<boolean>(false);
  const syncTimerRef = useRef<number | null>(null);

  // Personal Decks, Folders & Active Custom Deck state
  const [teacherDecks, setTeacherDecks] = useState<TeacherDeck[]>(() => loadLocalTeacherDecks());
  const [deckFolders, setDeckFolders] = useState<string[]>(() => loadLocalFolders());
  const [activeCustomDeck, setActiveCustomDeck] = useState<TeacherDeck | null>(null);
  const [activeUnitNumber, setActiveUnitNumber] = useState<number>(1);

  const activeLevel = progress.preferences.activeHskLevel;
  const { lang, sfxEnabled } = progress.preferences;

  const activeEntries = useMemo(
    () => (activeCustomDeck ? deckToVocabEntries(activeCustomDeck) : hskEntries),
    [activeCustomDeck, hskEntries],
  );

  // Keep /admin route synced with browser history back/forward
  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(window.location.pathname.replace(/\/+$/, '') === '/admin');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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

      const fallbackName =
        typeof rawUser.user_metadata?.full_name === 'string'
          ? rawUser.user_metadata.full_name
          : typeof rawUser.user_metadata?.name === 'string'
            ? rawUser.user_metadata.name
            : rawUser.email?.split('@')[0];

      const summary: AuthUserSummary = {
        id: rawUser.id,
        email: rawUser.email,
        displayName: fallbackName,
        avatarUrl:
          typeof rawUser.user_metadata?.avatar_url === 'string'
            ? rawUser.user_metadata.avatar_url
            : undefined,
        role: 'student',
      };
      setUser(summary);
      setAuthModalOpen(false);
      setTrialGateTriggered(false);
      setSyncing(true);

      const [profileRes, remoteProgress, cloudDecks] = await Promise.all([
        supabase
          ? supabase
              .from('profiles')
              .select('display_name, avatar_url, role')
              .eq('id', rawUser.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        pullCloudProgress(rawUser.id),
        listCloudDecks(rawUser.id),
      ]);

      if (!active) return;

      if (profileRes.data) {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                displayName: profileRes.data?.display_name || prev.displayName,
                avatarUrl: profileRes.data?.avatar_url || prev.avatarUrl,
                role: profileRes.data?.role === 'teacher' ? 'teacher' : 'student',
              }
            : prev,
        );
      }

      if (remoteProgress) {
        setProgress((local) => {
          const merged = mergeProgressStates(local, remoteProgress);
          saveProgress(merged);
          return merged;
        });
      }
      const resolvedDisplayName = profileRes.data?.display_name || fallbackName;
      const cloudIds = new Set(cloudDecks.map((d) => d.id));
      const localDecksSnapshot = loadLocalTeacherDecks();
      const byId = new Map<string, TeacherDeck>();
      const decksToPush: TeacherDeck[] = [];

      for (const cd of cloudDecks) {
        byId.set(cd.id, cd);
      }
      for (const ld of localDecksSnapshot) {
        // Only claim & push decks created locally (no ownerId) or already owned by this user
        const belongsToUser = !ld.ownerId || ld.ownerId === rawUser.id;
        const normalizedId = isValidUuid(ld.id) ? ld.id : generateUuid();
        const normalizedDeck: TeacherDeck = belongsToUser
          ? {
              ...ld,
              id: normalizedId,
              ownerId: rawUser.id,
              authorName: ld.authorName || resolvedDisplayName,
            }
          : ld;

        if (belongsToUser && !byId.has(normalizedDeck.id)) {
          byId.set(normalizedDeck.id, normalizedDeck);
          if (!cloudIds.has(normalizedDeck.id)) {
            decksToPush.push(normalizedDeck);
          }
        }
      }

      const mergedDecks = Array.from(byId.values());
      saveLocalTeacherDecks(mergedDecks);
      setTeacherDecks(mergedDecks);

      if (decksToPush.length > 0) {
        await Promise.all(decksToPush.map((d) => upsertCloudDeck(rawUser.id, d)));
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
        setActiveCustomDeck(found);
        setActiveMode('study');
      }
    });
  }, []);

  // Load active HSK level vocabulary immediately on mount/level change
  useEffect(() => {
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
  }, [activeLevel, reloadNonce]);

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

  // Track guest trial usage and prompt sign-up/sign-in once free trial limit is reached
  const trackGuestAction = useCallback(() => {
    if (user) return;
    setGuestActions((prev) => {
      const next = prev + 1;
      writeGuestActions(next);
      if (next >= GUEST_TRIAL_LIMIT) {
        setTrialGateTriggered(true);
        setAuthModalOpen(true);
      }
      return next;
    });
  }, [user]);

  const handleSelectLevel = useCallback((level: HskLevel) => {
    setActiveCustomDeck(null);
    setActiveUnitNumber(1);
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

  const handleUpdatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    if (typeof patch.sfxEnabled === 'boolean') {
      soundEngine.setEnabled(patch.sfxEnabled);
    }
    setProgress((prev) => updatePreferences(prev, patch));
  }, []);

  const handleRateCard = useCallback(
    (vocabId: string, rating: SrsRating) => {
      setProgress((prev) => recordSrsReview(prev, vocabId, rating));
      trackGuestAction();
    },
    [trackGuestAction],
  );

  const handleRecordPractice = useCallback(
    (vocabId: string, correct: boolean, xpDelta?: number) => {
      setProgress((prev) => recordPracticeActivity(prev, vocabId, correct, xpDelta));
      trackGuestAction();
    },
    [trackGuestAction],
  );

  const handleToggleMastered = useCallback((vocabId: string) => {
    setProgress((prev) => toggleMastered(prev, vocabId));
  }, []);

  const handleUpdateRoadmap = useCallback((patch: Partial<RoadmapGoal>) => {
    setProgress((prev) => updateRoadmap(prev, patch));
  }, []);

  const handleJumpToLevel = useCallback((level: HskLevel) => {
    setActiveCustomDeck(null);
    setActiveUnitNumber(1);
    setProgress((prev) => updatePreferences(prev, { activeHskLevel: level }));
    setActiveMode('study');
  }, []);

  const handleJumpToWriting = useCallback((entry: VocabEntry) => {
    setWritingTarget(entry);
    setActiveMode('writing');
  }, []);

  const handleSaveTeacherDeck = useCallback(
    (deck: TeacherDeck) => {
      const normalizedDeck: TeacherDeck = {
        ...deck,
        id: isValidUuid(deck.id) ? deck.id : generateUuid(),
        ownerId: user?.id ?? deck.ownerId,
        authorName: deck.authorName || user?.displayName,
      };
      setTeacherDecks((prev) => {
        const exists = prev.some((d) => d.id === deck.id || d.id === normalizedDeck.id);
        const next = exists
          ? prev.map((d) =>
              d.id === deck.id || d.id === normalizedDeck.id ? normalizedDeck : d,
            )
          : [normalizedDeck, ...prev];
        saveLocalTeacherDecks(next);
        return next;
      });
      if (user) {
        setSyncing(true);
        void upsertCloudDeck(user.id, normalizedDeck).finally(() => setSyncing(false));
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
    setActiveUnitNumber(1);
    setWritingTarget(null);
    setActiveMode((prev) =>
      prev === 'quiz' || prev === 'tones' || prev === 'study' ? prev : 'study',
    );
  }, []);

  const handleReorderTeacherDecks = useCallback((ordered: TeacherDeck[]) => {
    setTeacherDecks(ordered);
    saveLocalTeacherDecks(ordered);
  }, []);

  const handleCreateFolder = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setDeckFolders((prev) => {
      if (prev.includes(trimmed)) return prev;
      const next = [...prev, trimmed];
      saveLocalFolders(next);
      return next;
    });
  }, []);

  const handleDeleteFolder = useCallback(
    (name: string) => {
      setDeckFolders((prev) => {
        const next = prev.filter((f) => f !== name);
        saveLocalFolders(next);
        return next;
      });
      setTeacherDecks((prev) => {
        const changedIds = new Set<string>();
        const next = prev.map((d) => {
          const currentFolders = getDeckFolders(d);
          if (!currentFolders.includes(name)) return d;
          changedIds.add(d.id);
          const remaining = currentFolders.filter((f) => f !== name);
          return {
            ...d,
            folder: remaining[0],
            folders: remaining,
          };
        });
        saveLocalTeacherDecks(next);
        if (user) {
          for (const d of next) {
            if (changedIds.has(d.id)) {
              void upsertCloudDeck(user.id, d);
            }
          }
        }
        return next;
      });
    },
    [user],
  );

  const handleUpdateProfile = useCallback(
    async (patch: { displayName: string; role: 'student' | 'teacher' }) => {
      if (!user) return;
      setUser((prev) => (prev ? { ...prev, ...patch } : prev));
      if (supabase) {
        await supabase
          .from('profiles')
          .upsert(
            {
              id: user.id,
              display_name: patch.displayName,
              role: patch.role,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' },
          );
      }
    },
    [user],
  );

  const handleSyncNow = useCallback(() => {
    if (!user) return;
    setSyncing(true);
    const ownedLocalDecks = teacherDecks
      .filter((d) => !d.ownerId || d.ownerId === user.id)
      .map((d) => ({
        ...d,
        id: isValidUuid(d.id) ? d.id : generateUuid(),
        ownerId: user.id,
        authorName: d.authorName || user.displayName,
      }));
    void Promise.all([
      pushCloudProgress(user.id, progress, {
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      }),
      ...ownedLocalDecks.map((d) => upsertCloudDeck(user.id, d)),
    ]).finally(() => setSyncing(false));
  }, [progress, teacherDecks, user]);

  const handleSignOut = useCallback(() => {
    if (!supabase) return;
    void supabase.auth.signOut();
    setUser(null);
    setAccountModalOpen(false);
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

  const isVocabMode =
    activeMode === 'study' ||
    activeMode === 'quiz' ||
    activeMode === 'tones' ||
    activeMode === 'writing' ||
    activeMode === 'dictionary';

  if (isAdminRoute) {
    return (
      <AdminScreen
        lang={lang}
        progress={progress}
        localDecks={teacherDecks}
        onRecordPractice={handleRecordPractice}
        onExitAdmin={() => {
          window.history.pushState({}, '', '/');
          setIsAdminRoute(false);
        }}
      />
    );
  }

  return (
    <WorkspaceShell
      activeMode={activeMode}
      activeLevel={activeLevel}
      dueCount={dueCount}
      progress={progress}
      user={user}
      syncing={syncing}
      isLoading={(!activeCustomDeck && isVocabMode && loadingLevel) || syncing}
      activeCustomDeckTitle={activeCustomDeck?.title ?? null}
      personalDecks={teacherDecks}
      onSelectMode={setActiveMode}
      onSelectLevel={handleSelectLevel}
      onSelectCustomDeck={(deck) => {
        setActiveCustomDeck(deck);
        setActiveUnitNumber(1);
        setWritingTarget(null);
      }}
      onToggleLang={handleToggleLang}
      onToggleSfx={handleToggleSfx}
      onOpenAuth={() => {
        setTrialGateTriggered(false);
        setAuthModalOpen(true);
      }}
      onOpenAccount={() => setAccountModalOpen(true)}
      onSignOut={handleSignOut}
      onExitCustomDeck={() => setActiveCustomDeck(null)}
    >
      {authModalOpen && (
        <AuthModal
          lang={lang}
          trialGateTriggered={trialGateTriggered}
          trialLimit={GUEST_TRIAL_LIMIT}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {accountModalOpen && user && (
        <AccountModal
          user={user}
          progress={progress}
          syncing={syncing}
          onUpdateProfile={handleUpdateProfile}
          onUpdatePreferences={handleUpdatePreferences}
          onSyncNow={handleSyncNow}
          onSignOut={handleSignOut}
          onClose={() => setAccountModalOpen(false)}
        />
      )}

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

      <motion.div
        key={activeMode}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
      >
      {activeMode === 'home' ? (
        <HomeScreen
          progress={progress}
          activeLevel={activeLevel}
          dueCount={dueCount}
          onSelectMode={setActiveMode}
          onSelectLevelAndStudy={handleJumpToLevel}
        />
      ) : activeMode === 'roadmap' ? (
        <RoadmapScreen
          progress={progress}
          onUpdateRoadmap={handleUpdateRoadmap}
          onJumpToLevel={handleJumpToLevel}
        />
      ) : activeMode === 'teacher' ? (
        <TeacherStudioScreen
          lang={lang}
          decks={teacherDecks}
          folders={deckFolders}
          isSignedIn={Boolean(user)}
          authorName={user?.displayName || user?.email?.split('@')[0]}
          onSaveDeck={handleSaveTeacherDeck}
          onDeleteDeck={handleDeleteTeacherDeck}
          onReorderDecks={handleReorderTeacherDecks}
          onCreateFolder={handleCreateFolder}
          onDeleteFolder={handleDeleteFolder}
          onStudyDeck={handleStudyTeacherDeck}
        />
      ) : activeMode === 'dialogue' ? (
        <DialogueScreen
          lang={lang}
          onRecordPractice={handleRecordPractice}
          onTtsUnavailable={handleTtsUnavailable}
        />
      ) : activeMode === 'community' ? (
        <CommunityDecksScreen
          lang={lang}
          localPublicDecks={teacherDecks.filter((d) => d.isPublic)}
          onStudyDeck={handleStudyTeacherDeck}
          onCreateDeck={() => setActiveMode('teacher')}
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
              hskEntries={hskEntries}
              progress={progress}
              activeUnitNumber={activeUnitNumber}
              onSelectUnitNumber={(unit) => {
                setActiveCustomDeck(null);
                setActiveUnitNumber(unit);
              }}
              onRateCard={handleRateCard}
              onJumpToWriting={handleJumpToWriting}
              onToggleShowPinyin={handleToggleShowPinyin}
              onOpenCustomDecks={() => setActiveMode('teacher')}
              personalDecks={teacherDecks}
              personalFolders={deckFolders}
              activeCustomDeckId={activeCustomDeck?.id ?? null}
              onStudyPersonalDeck={handleStudyTeacherDeck}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'quiz' && (
            <QuizScreen
              entries={activeEntries}
              hskEntries={hskEntries}
              progress={progress}
              activeUnitNumber={activeUnitNumber}
              onSelectUnitNumber={(unit) => {
                setActiveCustomDeck(null);
                setActiveUnitNumber(unit);
              }}
              onRecordPractice={handleRecordPractice}
              onOpenCustomDecks={() => setActiveMode('teacher')}
              personalDecks={teacherDecks}
              personalFolders={deckFolders}
              activeCustomDeckId={activeCustomDeck?.id ?? null}
              onStudyPersonalDeck={handleStudyTeacherDeck}
              onTtsUnavailable={handleTtsUnavailable}
            />
          )}
          {activeMode === 'tones' && (
            <TonesScreen
              entries={activeEntries}
              hskEntries={hskEntries}
              progress={progress}
              activeUnitNumber={activeUnitNumber}
              onSelectUnitNumber={(unit) => {
                setActiveCustomDeck(null);
                setActiveUnitNumber(unit);
              }}
              onRecordPractice={handleRecordPractice}
              onOpenCustomDecks={() => setActiveMode('teacher')}
              personalDecks={teacherDecks}
              personalFolders={deckFolders}
              activeCustomDeckId={activeCustomDeck?.id ?? null}
              onStudyPersonalDeck={handleStudyTeacherDeck}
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
      </motion.div>
    </WorkspaceShell>
  );
}

export default App;
