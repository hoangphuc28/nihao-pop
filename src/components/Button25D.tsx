import type { ButtonHTMLAttributes } from 'react';

export type ButtonColor =
  | 'coral'
  | 'sunny'
  | 'mint'
  | 'sky'
  | 'lavender'
  | 'slate'
  | 'white';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface Button25DProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  color?: ButtonColor;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const COLOR_STYLES: Record<ButtonColor, string> = {
  coral:
    'bg-[#FF7A59] border-[#EA580C] border-b-[#EA580C] text-white hover:brightness-105',
  sunny:
    'bg-[#FBBF24] border-[#D97706] border-b-[#D97706] text-[#1E293B] hover:brightness-105',
  mint:
    'bg-[#10B981] border-[#059669] border-b-[#059669] text-white hover:brightness-105',
  sky:
    'bg-[#38BDF8] border-[#0284C7] border-b-[#0284C7] text-white hover:brightness-105',
  lavender:
    'bg-[#8B5CF6] border-[#6D28D9] border-b-[#6D28D9] text-white hover:brightness-105',
  slate:
    'bg-[#475569] border-[#1E293B] border-b-[#1E293B] text-white hover:brightness-105',
  white:
    'bg-white border-slate-200 border-b-slate-300 text-[#1E293B] hover:bg-slate-50',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-sm',
  md: 'px-5 py-2.5 text-base',
  lg: 'px-7 py-3.5 text-lg',
};

export function Button25D({
  color = 'coral',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...buttonProps
}: Button25DProps) {
  return (
    <button
      type={type}
      className={[
        'inline-flex items-center justify-center gap-2 font-display font-bold select-none cursor-pointer',
        'rounded-2xl border-2 border-b-[5px] bevel-25d',
        'transition-all duration-100',
        'active:translate-y-[3px] active:border-b-2',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A59]/60 focus-visible:ring-offset-2',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:active:border-b-[5px]',
        COLOR_STYLES[color],
        SIZE_STYLES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...buttonProps}
    >
      {children}
    </button>
  );
}
