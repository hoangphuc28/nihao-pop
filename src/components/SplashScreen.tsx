import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button25D } from './Button25D';
import { Card25D } from './Card25D';

export interface SplashScreenProps {
  lang: 'vi' | 'en';
  onStart: () => void;
  initialReady?: boolean;
}

const COPY = {
  en: {
    tagline: 'HSK 1–6 Mandarin Study Studio',
    loading: 'Preparing your study desk...',
    ready: 'Ready to study',
    start: 'Start Learning',
  },
  vi: {
    tagline: 'Góc học tiếng Trung HSK 1–6',
    loading: 'Đang chuẩn bị bàn học...',
    ready: 'Sẵn sàng học rồi!',
    start: 'Bắt đầu học',
  },
} as const;

const SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 24,
};

export function SplashScreen({
  lang,
  onStart,
  initialReady = false,
}: SplashScreenProps) {
  const [progress, setProgress] = useState(initialReady ? 100 : 0);
  const ready = progress >= 100;
  const t = COPY[lang];

  useEffect(() => {
    if (initialReady) {
      setProgress(100);
      return;
    }

    const intervalId = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(intervalId);
          return 100;
        }
        return Math.min(100, prev + 20);
      });
    }, 140);

    return () => window.clearInterval(intervalId);
  }, [initialReady]);

  return (
    <div className="study-canvas min-h-screen w-full flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className="w-full max-w-md"
      >
        <Card25D className="p-8 sm:p-10 text-center flex flex-col items-center gap-6">
          <motion.img
            src="/icon-192.svg"
            alt="NihaoPop icon"
            width={104}
            height={104}
            initial={{ scale: 0.85, rotate: -4 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={SPRING}
            className="w-24 h-24 sm:w-28 sm:h-28 drop-shadow-md select-none"
          />

          <div className="space-y-1.5">
            <h1 className="font-display font-extrabold text-5xl tracking-tight leading-none">
              <span className="text-[#1E293B]">Nihao</span>
              <span className="bg-gradient-to-r from-[#FF5A5F] via-[#FF7A59] to-[#F59E0B] bg-clip-text text-transparent">
                Pop
              </span>
            </h1>
            <p className="text-slate-600 font-bold text-base flex items-center justify-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
              <span>{t.tagline}</span>
            </p>
          </div>

          <div className="w-full space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-slate-500">
              <span>{ready ? t.ready : t.loading}</span>
              <span className="text-[#EA580C]">{progress}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-3.5 w-full rounded-full bg-slate-100 border-2 border-slate-200 overflow-hidden p-0.5"
            >
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#FF5A5F] via-[#FF7A59] to-[#FBBF24]"
                initial={{ width: `${initialReady ? 100 : 0}%` }}
                animate={{ width: `${progress}%` }}
                transition={SPRING}
              />
            </div>
          </div>

          <Button25D
            color="coral"
            size="lg"
            fullWidth
            disabled={!ready}
            onClick={onStart}
          >
            <span>{t.start}</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Button25D>
        </Card25D>
      </motion.div>
    </div>
  );
}
