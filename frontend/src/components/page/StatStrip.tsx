import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface Stat {
  label: string;
  value: ReactNode;
  /** A short qualifier under the value. */
  hint?: ReactNode;
  /** Colour the value by state, e.g. STATE_TEXT.warn. */
  tone?: string;
}

interface StatStripProps {
  stats: Stat[];
  className?: string;
}

const COLS: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
  6: 'sm:grid-cols-3 lg:grid-cols-6',
};

/**
 * Hairlines between cells of a bordered grid, right and below each cell. The
 * panel clips the ones on its outer edge, and an unfilled last row stays
 * plain instead of showing a grey gap.
 */
export const GRID_DIVIDERS = 'shadow-[1px_0_0_0_var(--border),0_1px_0_0_var(--border)]';

/** Key figures in one band, divided by hairlines, instead of a card per number. */
export function StatStrip({ stats, className }: StatStripProps) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 overflow-hidden rounded-lg border bg-card',
        COLS[stats.length] ?? 'sm:grid-cols-3 lg:grid-cols-4',
        className,
      )}
    >
      {stats.map((stat) => (
        <div key={stat.label} className={cn('min-w-0 px-4 py-3.5', GRID_DIVIDERS)}>
          <dt className="truncate text-xs text-muted-foreground">{stat.label}</dt>
          <dd className={cn('mt-1 truncate text-xl font-semibold tabular', stat.tone)}>{stat.value}</dd>
          {stat.hint && <dd className="mt-0.5 truncate text-xs text-muted-foreground">{stat.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
