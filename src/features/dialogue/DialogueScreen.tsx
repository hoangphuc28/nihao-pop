import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  Headphones,
  HelpCircle,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Users,
  Volume2,
} from 'lucide-react';
import type { HskLevel, Lang } from '../../data/types';
import { DIALOGUE_LESSONS, type DialogueLesson } from '../../data/dialogues';
import {
  fetchTatoebaMandarinSentences,
  TATOEBA_TOPICS,
  type TatoebaSentence,
} from '../../data/tatoebaApi';
import { soundEngine } from '../../audio/soundEngine';
import { ttsEngine } from '../../audio/ttsEngine';
import { Button25D } from '../../components/Button25D';
import { Card25D } from '../../components/Card25D';
import { t } from '../../i18n';

export interface DialogueScreenProps {
  lang: Lang;
  onRecordPractice: (vocabId: string, correct: boolean, xpDelta?: number) => void;
  onTtsUnavailable?: () => void;
}

type PracticeTab = 'listen' | 'roleplay' | 'quiz';

const COMPLETED_DIALOGUES_KEY = 'nihaopop_completed_dialogues_v1';

function loadCompletedDialogues(): string[] {
  try {
    const raw = localStorage.getItem(COMPLETED_DIALOGUES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveCompletedDialogues(ids: string[]): void {
  try {
    localStorage.setItem(COMPLETED_DIALOGUES_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Safe no-op
  }
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function stripPunctuation(str: string): string {
  return str.replace(/[\s，。！？、,.!?；;：“”"'（）()]/g, '');
}

export function DialogueScreen({
  lang,
  onRecordPractice,
  onTtsUnavailable,
}: DialogueScreenProps): React.JSX.Element {
  const [sourceTab, setSourceTab] = useState<'dialogues' | 'live'>('dialogues');
  const [hskFilter, setHskFilter] = useState<'all' | HskLevel>('all');
  const [selectedId, setSelectedId] = useState<string>(DIALOGUE_LESSONS[0].id);
  const [activeTab, setActiveTab] = useState<PracticeTab>('listen');
  const [completedIds, setCompletedIds] = useState<string[]>(() => loadCompletedDialogues());

  // Live Tatoeba Open API state
  const [liveTopic, setLiveTopic] = useState<string>('');
  const [liveSearchInput, setLiveSearchInput] = useState<string>('');
  const [liveSentences, setLiveSentences] = useState<TatoebaSentence[]>([]);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<boolean>(false);
  const [liveAudioOnly, setLiveAudioOnly] = useState<boolean>(false);
  const [revealedLiveIds, setRevealedLiveIds] = useState<Set<number>>(new Set());
  const [playingLiveId, setPlayingLiveId] = useState<number | null>(null);

  // Listen & Shadow state
  const [speed, setSpeed] = useState<'normal' | 'slow'>('normal');
  const [showHanzi, setShowHanzi] = useState(true);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [playingLineIdx, setPlayingLineIdx] = useState<number | null>(null);
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const playAllCancelledRef = useRef(false);
  const playTimerRef = useRef<number | null>(null);

  // Roleplay state
  const [userRole, setUserRole] = useState<'A' | 'B'>('B');
  const [roleStep, setRoleStep] = useState<number>(0);
  const [showRoleHint, setShowRoleHint] = useState<boolean>(false);
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [micTranscript, setMicTranscript] = useState<string>('');
  const [micMatched, setMicMatched] = useState<boolean | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Comprehension quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const filteredLessons = useMemo(() => {
    if (hskFilter === 'all') return DIALOGUE_LESSONS;
    return DIALOGUE_LESSONS.filter((d) => d.hsk === hskFilter);
  }, [hskFilter]);

  const activeLesson: DialogueLesson = useMemo(
    () =>
      DIALOGUE_LESSONS.find((d) => d.id === selectedId) ??
      filteredLessons[0] ??
      DIALOGUE_LESSONS[0],
    [selectedId, filteredLessons],
  );

  const stopPlayback = useCallback(() => {
    playAllCancelledRef.current = true;
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    ttsEngine.stopSpeaking();
    setIsPlayingAll(false);
    setPlayingLineIdx(null);
  }, []);

  const stopMic = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Safe stop
      }
      recognitionRef.current = null;
    }
    setIsListeningMic(false);
  }, []);

  // Cleanup on unmount or lesson/tab change
  useEffect(() => {
    return () => {
      stopPlayback();
      stopMic();
    };
  }, [stopPlayback, stopMic]);

  const handleSelectLesson = (lesson: DialogueLesson) => {
    soundEngine.playPop();
    stopPlayback();
    stopMic();
    setSelectedId(lesson.id);
    setRoleStep(0);
    setShowRoleHint(false);
    setMicTranscript('');
    setMicMatched(null);
    setQuizAnswers({});
  };

  const speakLine = useCallback(
    (text: string, lineIdx: number, rate: 'normal' | 'slow' = speed) => {
      setPlayingLineIdx(lineIdx);
      const ok = ttsEngine.speakChinese(text, rate);
      if (!ok) {
        onTtsUnavailable?.();
      }
    },
    [speed, onTtsUnavailable],
  );

  const handlePlayAll = () => {
    if (isPlayingAll) {
      stopPlayback();
      return;
    }
    playAllCancelledRef.current = false;
    setIsPlayingAll(true);

    const playNext = (idx: number) => {
      if (playAllCancelledRef.current || idx >= activeLesson.lines.length) {
        setIsPlayingAll(false);
        setPlayingLineIdx(null);
        return;
      }
      const line = activeLesson.lines[idx];
      speakLine(line.hanzi, idx, speed);
      // Estimate natural duration based on Hanzi length + pause between speakers
      const baseMs = Math.max(2200, line.hanzi.length * (speed === 'slow' ? 420 : 280) + 900);
      playTimerRef.current = window.setTimeout(() => {
        playNext(idx + 1);
      }, baseMs);
    };

    playNext(0);
  };

  // Auto-speak partner's line when entering their turn in Roleplay
  useEffect(() => {
    if (activeTab !== 'roleplay') return;
    const currentLine = activeLesson.lines[roleStep];
    if (!currentLine) return;
    if (currentLine.speaker !== userRole) {
      speakLine(currentLine.hanzi, roleStep, speed);
    }
  }, [activeTab, activeLesson, roleStep, userRole, speed, speakLine]);

  const handleStartMic = () => {
    const Ctor = getSpeechRecognitionCtor();
    const currentLine = activeLesson.lines[roleStep];
    if (!Ctor || !currentLine) return;

    if (isListeningMic) {
      stopMic();
      return;
    }

    setMicTranscript('');
    setMicMatched(null);
    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript ?? '';
      setMicTranscript(spoken);
      const expected = stripPunctuation(currentLine.hanzi);
      const actual = stripPunctuation(spoken);
      // Count overlapping CJK characters for forgiving, encouraging pronunciation check
      let overlap = 0;
      for (const ch of actual) {
        if (expected.includes(ch)) overlap += 1;
      }
      const ratio = expected.length > 0 ? overlap / expected.length : 0;
      const matched = ratio >= 0.45;
      setMicMatched(matched);
      if (matched) {
        soundEngine.playCorrect(1);
      } else {
        soundEngine.playPop();
      }
    };
    rec.onerror = () => {
      setIsListeningMic(false);
    };
    rec.onend = () => {
      setIsListeningMic(false);
    };
    recognitionRef.current = rec;
    setIsListeningMic(true);
    try {
      rec.start();
    } catch {
      setIsListeningMic(false);
    }
  };

  const handleAdvanceRoleplay = () => {
    soundEngine.playPop();
    stopMic();
    setShowRoleHint(false);
    setMicTranscript('');
    setMicMatched(null);
    if (roleStep + 1 >= activeLesson.lines.length) {
      soundEngine.playCorrect(2);
      onRecordPractice(activeLesson.id, true, 15);
      setCompletedIds((prev) => {
        const next = Array.from(new Set([...prev, activeLesson.id]));
        saveCompletedDialogues(next);
        return next;
      });
      setRoleStep(activeLesson.lines.length);
    } else {
      setRoleStep((s) => s + 1);
    }
  };

  const handleAnswerQuiz = (questionId: string, optionIdx: number, correctIdx: number) => {
    if (quizAnswers[questionId] !== undefined) return;
    const isCorrect = optionIdx === correctIdx;
    if (isCorrect) {
      soundEngine.playCorrect(1);
      onRecordPractice(`${activeLesson.id}-${questionId}`, true, 10);
    } else {
      soundEngine.playWrong();
    }
    const nextAnswers = { ...quizAnswers, [questionId]: optionIdx };
    setQuizAnswers(nextAnswers);

    if (Object.keys(nextAnswers).length === activeLesson.questions.length) {
      setCompletedIds((prev) => {
        const next = Array.from(new Set([...prev, activeLesson.id]));
        saveCompletedDialogues(next);
        return next;
      });
    }
  };

  const loadLiveBatch = useCallback(
    async (queryText: string) => {
      setLiveLoading(true);
      setLiveError(false);
      setRevealedLiveIds(new Set());
      try {
        const rows = await fetchTatoebaMandarinSentences(lang, queryText, 20);
        setLiveSentences(rows);
      } catch {
        setLiveError(true);
      } finally {
        setLiveLoading(false);
      }
    },
    [lang],
  );

  // Auto-fetch live Tatoeba sentences when switching to Live tab or changing language
  useEffect(() => {
    if (sourceTab !== 'live') return;
    void loadLiveBatch(liveTopic);
  }, [sourceTab, liveTopic, loadLiveBatch]);

  const roleplayFinished = roleStep >= activeLesson.lines.length;
  const currentRoleLine = activeLesson.lines[roleStep];
  const isUserTurn = Boolean(currentRoleLine && currentRoleLine.speaker === userRole);

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5">
      {/* Header + Source Switcher (Curated Dialogues vs Live Tatoeba Open API) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] flex items-center gap-2.5">
            <MessageCircle className="w-7 h-7 text-[#10B981]" />
            <span>{t(lang, 'dialogue.title')}</span>
          </h1>
          <p className="text-sm font-semibold text-slate-500 mt-0.5">
            {sourceTab === 'dialogues'
              ? t(lang, 'dialogue.subtitle')
              : t(lang, 'dialogue.liveSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button25D
            size="sm"
            color={sourceTab === 'dialogues' ? 'coral' : 'white'}
            onClick={() => {
              soundEngine.playPop();
              stopPlayback();
              stopMic();
              setSourceTab('dialogues');
            }}
          >
            <MessageCircle className="w-4 h-4" />
            <span>{t(lang, 'dialogue.sourceDialogues')}</span>
          </Button25D>
          <Button25D
            size="sm"
            color={sourceTab === 'live' ? 'sky' : 'white'}
            onClick={() => {
              soundEngine.playPop();
              stopPlayback();
              stopMic();
              setSourceTab('live');
            }}
          >
            <Globe className="w-4 h-4" />
            <span>{t(lang, 'dialogue.sourceLive')}</span>
          </Button25D>
        </div>
      </div>

      {/* LIVE TATOEBA OPEN API LISTENING STUDIO */}
      {sourceTab === 'live' ? (
        <div className="space-y-4">
          <Card25D className="p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {TATOEBA_TOPICS.map((topic) => {
                  const isActive = liveTopic === topic.query;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setLiveSearchInput(topic.query);
                        setLiveTopic(topic.query);
                      }}
                      className={[
                        'rounded-full border-2 px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer',
                        isActive
                          ? 'bg-[#1E293B] border-[#0F172A] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300',
                      ].join(' ')}
                    >
                      {lang === 'vi' ? topic.labelVi : topic.labelEn}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setSpeed((s) => (s === 'normal' ? 'slow' : 'normal'));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:border-slate-300 cursor-pointer"
                >
                  <Gauge className="w-3.5 h-3.5 text-[#FF7A59]" />
                  <span>{speed === 'normal' ? '1.0x' : '0.7x'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setLiveAudioOnly((v) => !v);
                    setRevealedLiveIds(new Set());
                  }}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold cursor-pointer transition-colors',
                    liveAudioOnly
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                  ].join(' ')}
                >
                  {liveAudioOnly ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {liveAudioOnly ? t(lang, 'dialogue.liveHide') : t(lang, 'dialogue.liveReveal')}
                  </span>
                </button>
                <Button25D
                  size="sm"
                  color="sky"
                  disabled={liveLoading}
                  onClick={() => {
                    soundEngine.playPop();
                    void loadLiveBatch(liveTopic);
                  }}
                >
                  <RefreshCw className={`w-4 h-4 ${liveLoading ? 'animate-spin' : ''}`} />
                  <span>{t(lang, 'dialogue.liveLoadMore')}</span>
                </Button25D>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLiveTopic(liveSearchInput.trim());
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={liveSearchInput}
                  onChange={(e) => setLiveSearchInput(e.target.value)}
                  placeholder={t(lang, 'dialogue.liveSearchPlaceholder')}
                  className="w-full rounded-xl border-2 border-slate-200 pl-10 pr-4 py-2 text-sm font-bold text-[#1E293B] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
              <Button25D type="submit" color="coral" size="sm">
                <Search className="w-4 h-4" />
              </Button25D>
            </form>
          </Card25D>

          {liveLoading ? (
            <Card25D className="p-10 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 text-[#38BDF8] animate-spin" />
              <p className="text-sm font-bold text-slate-500">{t(lang, 'dialogue.liveLoading')}</p>
            </Card25D>
          ) : liveError ? (
            <Card25D className="p-8 text-center space-y-3">
              <p className="text-sm font-bold text-rose-600">{t(lang, 'dialogue.liveError')}</p>
              <Button25D color="coral" size="sm" onClick={() => void loadLiveBatch(liveTopic)}>
                <RefreshCw className="w-4 h-4" />
                <span>{t(lang, 'app.retry')}</span>
              </Button25D>
            </Card25D>
          ) : liveSentences.length === 0 ? (
            <Card25D className="p-8 text-center text-sm font-bold text-slate-500">
              {t(lang, 'dialogue.liveEmpty')}
            </Card25D>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {liveSentences.map((item) => {
                const isHidden = liveAudioOnly && !revealedLiveIds.has(item.id);
                const isPlaying = playingLiveId === item.id;
                return (
                  <Card25D
                    key={item.id}
                    className={[
                      'p-4 flex flex-col justify-between gap-3 transition-all',
                      isPlaying ? 'ring-2 ring-[#FF7A59]' : '',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {isHidden ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedLiveIds((prev) => new Set([...prev, item.id]))
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-extrabold text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t(lang, 'dialogue.liveReveal')}</span>
                          </button>
                        ) : (
                          <>
                            <div className="font-hanzi font-bold text-lg sm:text-xl text-[#1E293B] leading-snug">
                              {item.hanzi}
                            </div>
                            <p className="text-xs sm:text-sm font-semibold text-slate-600">
                              {item.translation}
                            </p>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPlayingLiveId(item.id);
                            const ok = ttsEngine.speakChinese(item.hanzi, speed);
                            if (!ok) onTtsUnavailable?.();
                          }}
                          aria-label={t(lang, 'study.listenNormal')}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FF7A59] hover:bg-[#EA580C] text-white shadow-xs transition-colors cursor-pointer"
                        >
                          <Volume2 className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlayingLiveId(item.id);
                            const ok = ttsEngine.speakChinese(item.hanzi, 'slow');
                            if (!ok) onTtsUnavailable?.();
                          }}
                          title={t(lang, 'study.listenSlow')}
                          aria-label={t(lang, 'study.listenSlow')}
                          className="inline-flex h-10 px-2.5 items-center justify-center rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-extrabold text-slate-700 transition-colors cursor-pointer"
                        >
                          0.7x
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 pt-1 border-t border-slate-100">
                      <span>Tatoeba · #{item.id}</span>
                      <span>CC BY 2.0</span>
                    </div>
                  </Card25D>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* CURATED SITUATIONAL DIALOGUES STUDIO */
        <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        {/* Left: Lesson List with HSK Filter */}
        <Card25D className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 1, 2, 3, 4] as const).map((lvl) => {
              const active = hskFilter === lvl;
              return (
                <button
                  key={String(lvl)}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setHskFilter(lvl);
                  }}
                  className={[
                    'rounded-full border px-3 py-1 text-xs font-extrabold transition-colors cursor-pointer',
                    active
                      ? 'bg-[#1E293B] border-[#0F172A] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white',
                  ].join(' ')}
                >
                  {lvl === 'all' ? t(lang, 'dictionary.all') : `HSK ${lvl}`}
                </button>
              );
            })}
          </div>

          <div className="max-h-[540px] overflow-y-auto pr-1 space-y-2">
            {filteredLessons.map((lesson) => {
              const isSelected = lesson.id === activeLesson.id;
              const isDone = completedIds.includes(lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => handleSelectLesson(lesson)}
                  className={[
                    'w-full text-left rounded-2xl border-2 p-3.5 transition-all cursor-pointer space-y-1.5',
                    isSelected
                      ? 'bg-[#FFF5F2] border-[#FF7A59] shadow-xs'
                      : 'bg-white border-slate-100 hover:border-slate-200 hover:bg-slate-50/70',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-600">
                        HSK {lesson.hsk}
                      </span>
                      <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-[#0284C7]">
                        {lang === 'vi' ? lesson.topicVi : lesson.topicEn}
                      </span>
                    </div>
                    {isDone && <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />}
                  </div>
                  <div className="font-display font-extrabold text-sm text-[#1E293B] leading-snug">
                    {lang === 'vi' ? lesson.titleVi : lesson.titleEn}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-500 line-clamp-2">
                    {lang === 'vi' ? lesson.scenarioVi : lesson.scenarioEn}
                  </p>
                </button>
              );
            })}
          </div>
        </Card25D>

        {/* Right: Active Conversation Practice Stage */}
        <Card25D className="p-5 sm:p-6 space-y-5">
          {/* Lesson Title + 3 Mode Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-xs font-extrabold text-[#EA580C]">
                  HSK {activeLesson.hsk}
                </span>
                <span className="text-xs font-extrabold text-slate-400">
                  {lang === 'vi' ? activeLesson.topicVi : activeLesson.topicEn}
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#1E293B] mt-1">
                {lang === 'vi' ? activeLesson.titleVi : activeLesson.titleEn}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-500">
                {lang === 'vi' ? activeLesson.scenarioVi : activeLesson.scenarioEn}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 shrink-0">
              <Button25D
                size="sm"
                color={activeTab === 'listen' ? 'coral' : 'white'}
                onClick={() => {
                  soundEngine.playPop();
                  stopPlayback();
                  stopMic();
                  setActiveTab('listen');
                }}
              >
                <Headphones className="w-4 h-4" />
                <span>{t(lang, 'dialogue.tabListen')}</span>
              </Button25D>
              <Button25D
                size="sm"
                color={activeTab === 'roleplay' ? 'mint' : 'white'}
                onClick={() => {
                  soundEngine.playPop();
                  stopPlayback();
                  setRoleStep(0);
                  setShowRoleHint(false);
                  setActiveTab('roleplay');
                }}
              >
                <Users className="w-4 h-4" />
                <span>{t(lang, 'dialogue.tabRoleplay')}</span>
              </Button25D>
              <Button25D
                size="sm"
                color={activeTab === 'quiz' ? 'sky' : 'white'}
                onClick={() => {
                  soundEngine.playPop();
                  stopPlayback();
                  stopMic();
                  setActiveTab('quiz');
                }}
              >
                <HelpCircle className="w-4 h-4" />
                <span>{t(lang, 'dialogue.tabQuiz')}</span>
              </Button25D>
            </div>
          </div>

          {/* TAB 1: LISTEN & SHADOW */}
          {activeTab === 'listen' && (
            <div className="space-y-4">
              {/* Audio & Display Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button25D
                    size="sm"
                    color={isPlayingAll ? 'sunny' : 'coral'}
                    onClick={handlePlayAll}
                  >
                    {isPlayingAll ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>{t(lang, 'dialogue.stopAudio')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{t(lang, 'dialogue.playAll')}</span>
                      </>
                    )}
                  </Button25D>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setSpeed((s) => (s === 'normal' ? 'slow' : 'normal'));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:border-slate-300 cursor-pointer"
                  >
                    <Gauge className="w-3.5 h-3.5 text-[#FF7A59]" />
                    <span>{speed === 'normal' ? '1.0x' : '0.7x'}</span>
                  </button>
                </div>

                {/* Visibility Toggles for Pure Listening Practice */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      label: t(lang, 'dialogue.toggleHanzi'),
                      on: showHanzi,
                      toggle: () => setShowHanzi((v) => !v),
                    },
                    {
                      label: 'Pinyin',
                      on: showPinyin,
                      toggle: () => setShowPinyin((v) => !v),
                    },
                    {
                      label: t(lang, 'dialogue.toggleMeaning'),
                      on: showTranslation,
                      toggle: () => setShowTranslation((v) => !v),
                    },
                  ].map((ctrl) => (
                    <button
                      key={ctrl.label}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        ctrl.toggle();
                      }}
                      className={[
                        'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-extrabold transition-colors cursor-pointer',
                        ctrl.on
                          ? 'bg-sky-50 border-sky-200 text-[#0284C7]'
                          : 'bg-white border-slate-200 text-slate-400',
                      ].join(' ')}
                    >
                      {ctrl.on ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{ctrl.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Chat Bubbles */}
              <div className="space-y-3">
                {activeLesson.lines.map((line, idx) => {
                  const isA = line.speaker === 'A';
                  const isPlaying = playingLineIdx === idx;
                  return (
                    <div
                      key={idx}
                      className={`flex ${isA ? 'justify-start' : 'justify-end'}`}
                    >
                      <button
                        type="button"
                        onClick={() => speakLine(line.hanzi, idx, speed)}
                        className={[
                          'max-w-[88%] sm:max-w-[78%] text-left rounded-2xl border-2 px-4 py-3 transition-all cursor-pointer space-y-1',
                          isPlaying
                            ? 'border-[#FF7A59] bg-orange-50/90 shadow-sm scale-[1.01]'
                            : isA
                              ? 'bg-white border-slate-200 hover:border-sky-300'
                              : 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-300',
                        ].join(' ')}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[11px] font-extrabold text-slate-500">
                            {isA
                              ? lang === 'vi'
                                ? activeLesson.roleA.vi
                                : activeLesson.roleA.en
                              : lang === 'vi'
                                ? activeLesson.roleB.vi
                                : activeLesson.roleB.en}
                          </span>
                          <Volume2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isPlaying ? 'text-[#EA580C]' : 'text-slate-400'
                            }`}
                          />
                        </div>

                        {showHanzi && (
                          <div className="font-hanzi font-bold text-lg sm:text-xl text-[#1E293B] leading-snug">
                            {line.hanzi}
                          </div>
                        )}
                        {showPinyin && (
                          <div className="text-xs sm:text-sm font-bold text-[#0284C7]">
                            {line.pinyin}
                          </div>
                        )}
                        {showTranslation && (
                          <div className="text-xs sm:text-sm font-semibold text-slate-600">
                            {lang === 'vi' ? line.vi : line.en}
                          </div>
                        )}
                        {!showHanzi && !showPinyin && !showTranslation && (
                          <div className="text-xs font-extrabold text-slate-400 italic">
                            {t(lang, 'dialogue.tapToListenOnly')}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: INTERACTIVE ROLEPLAY / SPEAKING */}
          {activeTab === 'roleplay' && (
            <div className="space-y-4">
              {/* Role Picker */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-600">
                    {t(lang, 'dialogue.pickRole')}:
                  </span>
                  {(['A', 'B'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        stopMic();
                        setUserRole(r);
                        setRoleStep(0);
                        setShowRoleHint(false);
                        setMicTranscript('');
                        setMicMatched(null);
                      }}
                      className={[
                        'rounded-xl border-2 px-3 py-1 text-xs font-extrabold cursor-pointer transition-colors',
                        userRole === r
                          ? 'bg-[#10B981] border-[#059669] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300',
                      ].join(' ')}
                    >
                      {r === 'A'
                        ? lang === 'vi'
                          ? activeLesson.roleA.vi
                          : activeLesson.roleA.en
                        : lang === 'vi'
                          ? activeLesson.roleB.vi
                          : activeLesson.roleB.en}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-extrabold text-slate-500">
                  {Math.min(roleStep + 1, activeLesson.lines.length)} / {activeLesson.lines.length}
                </span>
              </div>

              {roleplayFinished ? (
                <div className="rounded-3xl bg-emerald-50 border-2 border-emerald-200 p-8 text-center space-y-4">
                  <CheckCircle2 className="w-12 h-12 text-[#10B981] mx-auto" />
                  <h3 className="font-display text-xl font-extrabold text-emerald-900">
                    {t(lang, 'dialogue.roleplayComplete')} (+15 XP)
                  </h3>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button25D
                      color="mint"
                      size="sm"
                      onClick={() => {
                        setRoleStep(0);
                        setShowRoleHint(false);
                      }}
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{t(lang, 'quiz.playAgain')}</span>
                    </Button25D>
                    <Button25D
                      color="sky"
                      size="sm"
                      onClick={() => setActiveTab('quiz')}
                    >
                      <HelpCircle className="w-4 h-4" />
                      <span>{t(lang, 'dialogue.tabQuiz')}</span>
                    </Button25D>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Previous turns history */}
                  {roleStep > 0 && (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1 opacity-75">
                      {activeLesson.lines.slice(0, roleStep).map((line, idx) => (
                        <div
                          key={idx}
                          className={`flex ${line.speaker === userRole ? 'justify-end' : 'justify-start'}`}
                        >
                          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                            <span className="font-hanzi font-bold text-sm text-[#1E293B]">
                              {line.hanzi}
                            </span>
                            <span className="text-slate-500 ml-2">
                              {lang === 'vi' ? line.vi : line.en}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Active Turn Card */}
                  {currentRoleLine && (
                    <div
                      className={[
                        'rounded-3xl border-2 p-6 space-y-4',
                        isUserTurn
                          ? 'bg-emerald-50/70 border-emerald-300'
                          : 'bg-sky-50/70 border-sky-200',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-extrabold text-[#1E293B]">
                          {isUserTurn
                            ? t(lang, 'dialogue.yourTurn')
                            : t(lang, 'dialogue.partnerTurn')}
                        </span>
                        <button
                          type="button"
                          onClick={() => speakLine(currentRoleLine.hanzi, roleStep, speed)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white border-2 border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:border-sky-300 cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4 text-[#0284C7]" />
                          <span>{t(lang, 'dialogue.listenSample')}</span>
                        </button>
                      </div>

                      {!isUserTurn ? (
                        <div className="space-y-1.5">
                          <div className="font-hanzi font-bold text-2xl text-[#1E293B]">
                            {currentRoleLine.hanzi}
                          </div>
                          <div className="text-sm font-bold text-[#0284C7]">
                            {currentRoleLine.pinyin}
                          </div>
                          <div className="text-sm font-semibold text-slate-600">
                            {lang === 'vi' ? currentRoleLine.vi : currentRoleLine.en}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="text-base sm:text-lg font-extrabold text-[#1E293B]">
                            “{lang === 'vi' ? currentRoleLine.vi : currentRoleLine.en}”
                          </div>

                          {showRoleHint ? (
                            <div className="rounded-2xl bg-white border border-emerald-200 px-4 py-3 space-y-1">
                              <div className="font-hanzi font-bold text-xl text-[#1E293B]">
                                {currentRoleLine.hanzi}
                              </div>
                              <div className="text-sm font-bold text-[#0284C7]">
                                {currentRoleLine.pinyin}
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowRoleHint(true)}
                              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 hover:underline cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t(lang, 'dialogue.showHint')}</span>
                            </button>
                          )}

                          {micTranscript && (
                            <div
                              className={[
                                'rounded-xl border px-3 py-2 text-xs font-bold',
                                micMatched
                                  ? 'bg-emerald-100/80 border-emerald-300 text-emerald-900'
                                  : 'bg-amber-50 border-amber-200 text-amber-800',
                              ].join(' ')}
                            >
                              {t(lang, 'dialogue.youSaid')}: <span className="font-hanzi text-sm">{micTranscript}</span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5 pt-2">
                        {isUserTurn && speechSupported && (
                          <Button25D
                            color={isListeningMic ? 'sunny' : 'coral'}
                            size="md"
                            onClick={handleStartMic}
                          >
                            {isListeningMic ? (
                              <>
                                <MicOff className="w-4 h-4" />
                                <span>{t(lang, 'dialogue.listeningMic')}</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-4 h-4" />
                                <span>{t(lang, 'dialogue.speakNow')}</span>
                              </>
                            )}
                          </Button25D>
                        )}
                        <Button25D color="mint" size="md" onClick={handleAdvanceRoleplay}>
                          <span>{t(lang, 'dialogue.nextTurn')}</span>
                        </Button25D>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LISTENING COMPREHENSION QUIZ */}
          {activeTab === 'quiz' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-sky-50/70 border border-sky-200 p-3.5">
                <p className="text-xs sm:text-sm font-bold text-sky-900">
                  {t(lang, 'dialogue.quizHint')}
                </p>
                <Button25D size="sm" color="sky" onClick={handlePlayAll}>
                  {isPlayingAll ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>{t(lang, 'dialogue.stopAudio')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t(lang, 'dialogue.playAll')}</span>
                    </>
                  )}
                </Button25D>
              </div>

              {activeLesson.questions.map((q, qIdx) => {
                const picked = quizAnswers[q.id];
                const options = lang === 'vi' ? q.optionsVi : q.optionsEn;
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border-2 border-slate-200/80 bg-white p-4 space-y-3"
                  >
                    <h3 className="font-display font-extrabold text-base text-[#1E293B]">
                      {qIdx + 1}. {lang === 'vi' ? q.promptVi : q.promptEn}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {options.map((opt, oIdx) => {
                        const isChosen = picked === oIdx;
                        const isRight = oIdx === q.correctIndex;
                        const answered = picked !== undefined;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={answered}
                            onClick={() => handleAnswerQuiz(q.id, oIdx, q.correctIndex)}
                            className={[
                              'text-left rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold transition-all cursor-pointer disabled:cursor-default',
                              answered && isRight
                                ? 'bg-emerald-50 border-[#10B981] text-emerald-900'
                                : answered && isChosen && !isRight
                                  ? 'bg-rose-50 border-rose-400 text-rose-900'
                                  : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:border-sky-300 hover:bg-white',
                            ].join(' ')}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card25D>
      </div>
      )}
    </div>
  );
}
