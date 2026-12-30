export type ElementBadgeTone = 'emerald' | 'hazmat' | 'crystal' | 'neutral';
export type ElementBadgeSize = 'xs' | 'sm' | 'md' | 'lg';

interface ElementBadgeProps {
  symbol: string;
  number?: string | number;
  tone?: ElementBadgeTone;
  size?: ElementBadgeSize;
  active?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<ElementBadgeSize, { box: string; symbol: string; num: string }> = {
  xs: {
    box: 'h-6 w-6 rounded-[4px]',
    symbol: 'text-[10px] font-extrabold leading-none tracking-tight',
    num: 'hidden',
  },
  sm: {
    box: 'h-8 w-8 rounded-[5px]',
    symbol: 'text-xs font-extrabold leading-none tracking-tight mt-0.5',
    num: 'text-[8px] font-mono font-bold leading-none top-0.5 right-1',
  },
  md: {
    box: 'h-9 w-9 rounded-[6px]',
    symbol: 'text-sm font-extrabold leading-none tracking-tight mt-1',
    num: 'text-[9px] font-mono font-bold leading-none top-0.5 right-1',
  },
  lg: {
    box: 'h-16 w-16 rounded-lg',
    symbol: 'text-2xl font-black leading-none tracking-tight mt-1.5',
    num: 'text-[11px] font-mono font-bold leading-none top-1.5 right-2',
  },
};

const TONE_CLASSES: Record<ElementBadgeTone, { base: string; active: string }> = {
  emerald: {
    base: 'border-brand-500/40 bg-brand-500/10 text-brand-700 dark:border-brand-400/35 dark:bg-brand-500/15 dark:text-brand-300',
    active:
      'border-brand-300/80 bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lab-glow',
  },
  hazmat: {
    base: 'border-hazmat-500/45 bg-hazmat-500/10 text-hazmat-700 dark:border-hazmat-400/40 dark:bg-hazmat-500/15 dark:text-hazmat-300',
    active:
      'border-hazmat-300/80 bg-gradient-to-br from-hazmat-400 to-hazmat-600 text-lab-950 shadow-sm',
  },
  crystal: {
    base: 'border-crystal-500/40 bg-crystal-500/10 text-crystal-700 dark:border-crystal-400/35 dark:bg-crystal-500/15 dark:text-crystal-300',
    active:
      'border-crystal-300/80 bg-gradient-to-br from-crystal-400 to-crystal-600 text-white shadow-sm',
  },
  neutral: {
    base: 'border-lab-300/80 bg-lab-100/90 text-lab-600 dark:border-lab-700 dark:bg-lab-850 dark:text-lab-400',
    active: 'border-brand-400/60 bg-brand-600 text-white shadow-sm',
  },
};

export function ElementBadge({
  symbol,
  number,
  tone = 'emerald',
  size = 'sm',
  active = false,
  className = '',
}: ElementBadgeProps) {
  const s = SIZE_CLASSES[size];
  const t = TONE_CLASSES[tone];

  return (
    <span
      dir="ltr"
      aria-hidden="true"
      class={`relative inline-flex shrink-0 select-none items-center justify-center border transition-[transform,background-color,border-color,color,box-shadow] duration-150 ${s.box} ${
        active ? t.active : t.base
      } ${className}`}
    >
      {number !== undefined && (
        <span class={`absolute tabular-nums opacity-85 ${s.num}`}>{number}</span>
      )}
      <span class={s.symbol}>{symbol}</span>
    </span>
  );
}
