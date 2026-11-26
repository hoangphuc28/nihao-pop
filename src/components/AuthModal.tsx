import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Cloud, Mail, Sparkles, X } from 'lucide-react';
import type { Lang } from '../data/types';
import { t } from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { Button25D } from './Button25D';
import { Card25D } from './Card25D';

export interface AuthModalProps {
  lang: Lang;
  trialGateTriggered?: boolean;
  trialLimit?: number;
  onClose: () => void;
}

export function AuthModal({
  lang,
  trialGateTriggered = false,
  trialLimit = 8,
  onClose,
}: AuthModalProps): React.JSX.Element {
  const [email, setEmail] = useState('');
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'facebook' | 'email' | null>(
    null,
  );
  const [emailSent, setEmailSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleOAuth = async (provider: 'google' | 'facebook') => {
    if (!supabase) return;
    setLoadingProvider(provider);
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      setErrorMsg(error.message);
      setLoadingProvider(null);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !email.trim()) return;
    setLoadingProvider('email');
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    setLoadingProvider(null);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setEmailSent(true);
    }
  };

  const isBusy = loadingProvider !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'auth.modalTitle')}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className="w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <Card25D className="relative p-6 sm:p-7 space-y-5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          {trialGateTriggered ? (
            <div className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-4 space-y-1.5 pr-8">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#EA580C]">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span>{t(lang, 'auth.trialTitle', { count: trialLimit })}</span>
              </div>
              <p className="text-sm font-bold text-[#1E293B] leading-snug">
                {t(lang, 'auth.trialDesc')}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-3 pr-6">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF7A59] to-[#FF5A5F] text-white shadow-sm">
                <Cloud className="h-6 w-6" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#1E293B]">
                  {t(lang, 'auth.modalTitle')}
                </h2>
                <p className="text-xs font-semibold text-slate-500">
                  {t(lang, 'auth.modalDesc')}
                </p>
              </div>
            </div>
          )}

          {!isSupabaseConfigured ? (
            <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800 flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
              <span>{t(lang, 'auth.notConfigured')}</span>
            </div>
          ) : emailSent ? (
            <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500 mt-0.5" />
              <span>{t(lang, 'auth.emailSent')}</span>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Google OAuth */}
              <Button25D
                color="coral"
                size="md"
                fullWidth
                disabled={isBusy}
                onClick={() => handleOAuth('google')}
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3l3.18 2.47c1.86-1.71 2.93-4.23 2.93-7.21 0-.4-.04-.79-.23-1.18z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.65 0 4.88-.88 6.51-2.39l-3.18-2.47c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.38v2.55C5.01 19.8 8.33 22 12.17 22z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.66 14.03a5.88 5.88 0 0 1 0-3.78V7.7H3.38a9.83 9.83 0 0 0 0 8.88l3.28-2.55z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 6.2c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.26 14.82 2.3 12.17 2.3 8.33 2.3 5.01 4.5 3.38 7.7l3.28 2.55c.78-2.32 2.95-4.05 5.51-4.05z"
                  />
                </svg>
                <span>{t(lang, 'auth.signInGoogle')}</span>
              </Button25D>

              {/* Facebook OAuth */}
              <Button25D
                color="sky"
                size="md"
                fullWidth
                disabled={isBusy}
                onClick={() => handleOAuth('facebook')}
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.43-4.92 8.43-9.94z"
                  />
                </svg>
                <span>{t(lang, 'auth.signInFacebook')}</span>
              </Button25D>

              <div className="relative flex items-center justify-center py-1">
                <div className="h-px w-full bg-slate-200" />
                <span className="bg-white px-3 text-xs font-bold text-slate-400 whitespace-nowrap">
                  {t(lang, 'auth.orEmail')}
                </span>
                <div className="h-px w-full bg-slate-200" />
              </div>

              <form onSubmit={handleEmailLogin} className="space-y-2.5">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t(lang, 'auth.emailPlaceholder')}
                  className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm font-bold text-[#1E293B] focus:border-[#FF7A59] focus:bg-white focus:outline-none"
                />
                <Button25D
                  type="submit"
                  color="white"
                  size="md"
                  fullWidth
                  disabled={isBusy || !email.trim()}
                >
                  <Mail className="h-4 w-4 text-[#FF7A59]" />
                  <span>{t(lang, 'auth.signInEmail')}</span>
                </Button25D>
              </form>

              {errorMsg && (
                <p className="text-xs font-bold text-rose-600 text-center">{errorMsg}</p>
              )}
            </div>
          )}
        </Card25D>
      </motion.div>
    </div>
  );
}
