import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Cloud,
  Flame,
  GraduationCap,
  LogOut,
  RefreshCw,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { ProgressState, UserPreferences } from '../storage/progressStore';
import { soundEngine } from '../audio/soundEngine';
import { t } from '../i18n';
import { Button25D } from './Button25D';
import { Card25D } from './Card25D';
import type { AuthUserSummary } from './WorkspaceShell';

export interface AccountModalProps {
  user: AuthUserSummary;
  progress: ProgressState;
  syncing: boolean;
  onUpdateProfile: (patch: { displayName: string; role: 'student' | 'teacher' }) => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onSyncNow: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

const DAILY_GOALS = [10, 20, 30, 50] as const;

export function AccountModal({
  user,
  progress,
  syncing,
  onUpdateProfile,
  onUpdatePreferences,
  onSyncNow,
  onSignOut,
  onClose,
}: AccountModalProps): React.JSX.Element {
  const { lang, dailyGoal, showPinyin, toneColors, autoPlayTts, sfxEnabled } =
    progress.preferences;

  const [tab, setTab] = useState<'profile' | 'settings'>('profile');
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [role, setRole] = useState<'student' | 'teacher'>(user.role ?? 'student');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const masteredCount = Object.values(progress.cards).filter(
    (c) => c.status === 'mastered',
  ).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    soundEngine.playPop();
    await onUpdateProfile({ displayName: displayName.trim() || user.email || 'Learner', role });
    setSaving(false);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'account.title')}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className="w-full max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <Card25D className="relative p-6 space-y-5 max-h-[90vh] overflow-y-auto">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Header with Avatar + Email + Cloud badge */}
          <div className="flex items-center gap-3.5 pr-8">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt=""
                className="h-14 w-14 rounded-2xl border-2 border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF7A59] to-[#FBBF24] font-display text-2xl font-extrabold text-white shadow-sm">
                {(user.displayName || user.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold text-[#1E293B] truncate">
                {user.displayName || user.email}
              </h2>
              <p className="text-xs font-semibold text-slate-500 truncate">{user.email}</p>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                <Cloud className="h-3 w-3" />
                <span>{syncing ? t(lang, 'auth.syncing') : t(lang, 'auth.cloudSynced')}</span>
              </div>
            </div>
          </div>

          {/* Quick Stats Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-orange-50/80 border border-orange-200/80 p-3 text-center">
              <div className="inline-flex items-center gap-1 text-[#EA580C] font-display text-lg font-extrabold">
                <Flame className="h-4 w-4 fill-[#FF7A59]" />
                <span>{progress.dailyStreak}</span>
              </div>
              <div className="text-[11px] font-bold text-slate-500">
                {t(lang, 'nav.streakDays', { count: progress.dailyStreak })}
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3 text-center">
              <div className="inline-flex items-center gap-1 text-[#D97706] font-display text-lg font-extrabold">
                <Sparkles className="h-4 w-4" />
                <span>{progress.totalXp}</span>
              </div>
              <div className="text-[11px] font-bold text-slate-500">{t(lang, 'roadmap.totalXp')}</div>
            </div>
            <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/80 p-3 text-center">
              <div className="font-display text-lg font-extrabold text-[#059669]">
                {masteredCount}
              </div>
              <div className="text-[11px] font-bold text-slate-500">
                {t(lang, 'roadmap.totalMastered')}
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="grid grid-cols-2 gap-2">
            <Button25D
              size="sm"
              color={tab === 'profile' ? 'coral' : 'white'}
              onClick={() => {
                soundEngine.playPop();
                setTab('profile');
              }}
            >
              <User className="h-4 w-4" />
              <span>{t(lang, 'account.profileTab')}</span>
            </Button25D>
            <Button25D
              size="sm"
              color={tab === 'settings' ? 'sky' : 'white'}
              onClick={() => {
                soundEngine.playPop();
                setTab('settings');
              }}
            >
              <Settings className="h-4 w-4" />
              <span>{t(lang, 'account.settingsTab')}</span>
            </Button25D>
          </div>

          {tab === 'profile' ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
                  {t(lang, 'account.displayName')}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-bold text-[#1E293B] focus:border-[#FF7A59] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-600 mb-1.5">
                  {t(lang, 'account.role')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setRole('student');
                    }}
                    className={[
                      'flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-extrabold cursor-pointer',
                      role === 'student'
                        ? 'border-[#38BDF8] bg-sky-50 text-[#0284C7]'
                        : 'border-slate-200 bg-white text-slate-600',
                    ].join(' ')}
                  >
                    <User className="h-4 w-4" />
                    <span>{t(lang, 'account.roleStudent')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setRole('teacher');
                    }}
                    className={[
                      'flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-extrabold cursor-pointer',
                      role === 'teacher'
                        ? 'border-[#FF7A59] bg-orange-50 text-[#EA580C]'
                        : 'border-slate-200 bg-white text-slate-600',
                    ].join(' ')}
                  >
                    <GraduationCap className="h-4 w-4" />
                    <span>{t(lang, 'account.roleTeacher')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <Button25D
                  type="button"
                  color="white"
                  size="sm"
                  disabled={syncing}
                  onClick={() => {
                    soundEngine.playPop();
                    onSyncNow();
                  }}
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{t(lang, 'account.syncNow')}</span>
                </Button25D>

                <Button25D type="submit" color="mint" size="sm" disabled={saving}>
                  {savedToast ? <Check className="h-4 w-4" /> : null}
                  <span>{savedToast ? t(lang, 'account.saved') : t(lang, 'account.saveProfile')}</span>
                </Button25D>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-extrabold text-slate-600 mb-2">
                  {t(lang, 'account.dailyGoal')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {DAILY_GOALS.map((g) => (
                    <Button25D
                      key={g}
                      size="sm"
                      color={dailyGoal === g ? 'sky' : 'white'}
                      onClick={() => {
                        soundEngine.playPop();
                        onUpdatePreferences({ dailyGoal: g });
                      }}
                    >
                      {t(lang, 'roadmap.wordsPerDay', { count: g })}
                    </Button25D>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {(
                  [
                    ['showPinyin', t(lang, 'account.showPinyin'), showPinyin],
                    ['toneColors', t(lang, 'account.toneColors'), toneColors],
                    ['autoPlayTts', t(lang, 'account.autoPlayTts'), autoPlayTts],
                    ['sfxEnabled', t(lang, 'account.sfx'), sfxEnabled],
                  ] as const
                ).map(([key, label, value]) => (
                  <button
                    key={key}
                    type="button"
                    role="switch"
                    aria-checked={value}
                    onClick={() => {
                      soundEngine.playPop();
                      onUpdatePreferences({ [key]: !value });
                    }}
                    className="w-full flex items-center justify-between rounded-xl border-2 border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-bold text-[#1E293B] cursor-pointer hover:border-slate-300"
                  >
                    <span>{label}</span>
                    <span
                      className={[
                        'inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors',
                        value ? 'bg-[#10B981]' : 'bg-slate-300',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'h-5 w-5 rounded-full bg-white shadow-xs transition-transform',
                          value ? 'translate-x-5' : 'translate-x-0',
                        ].join(' ')}
                      />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <Button25D
              color="white"
              size="sm"
              onClick={() => {
                soundEngine.playPop();
                onSignOut();
                onClose();
              }}
              className="!text-rose-600 hover:!bg-rose-50"
            >
              <LogOut className="h-4 w-4" />
              <span>{t(lang, 'auth.signOut')}</span>
            </Button25D>
          </div>
        </Card25D>
      </motion.div>
    </div>
  );
}
