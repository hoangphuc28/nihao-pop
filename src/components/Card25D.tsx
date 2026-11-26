import type { ReactNode } from 'react';

export interface Card25DProps {
  children: ReactNode;
  className?: string;
}

export function Card25D({ children, className = '' }: Card25DProps) {
  return (
    <div
      className={[
        'rounded-3xl bg-white/95 backdrop-blur-md border-2 border-slate-200/90 border-b-[6px] border-b-slate-300/90 card-25d',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}
