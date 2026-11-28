import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import { Button25D } from './Button25D';
import { Card25D } from './Card25D';

export interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmModalProps): React.JSX.Element {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className="w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <Card25D className="relative p-6 space-y-5">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex items-start gap-3.5 pr-6">
            <div
              className={[
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                danger
                  ? 'bg-rose-100 text-rose-600'
                  : 'bg-amber-100 text-amber-600',
              ].join(' ')}
            >
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-extrabold text-[#1E293B]">
                {title}
              </h2>
              <p className="text-sm font-semibold text-slate-600 leading-relaxed">
                {message}
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button25D color="white" size="sm" fullWidth className="sm:w-auto" onClick={onCancel}>
              {cancelLabel}
            </Button25D>
            <Button25D
              color={danger ? 'coral' : 'sky'}
              size="sm"
              fullWidth
              className="sm:w-auto"
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button25D>
          </div>
        </Card25D>
      </motion.div>
    </div>
  );
}
