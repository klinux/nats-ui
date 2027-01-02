import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * A flat bordered surface for content that needs an edge: tables, lists,
 * charts, forms. No shadow, no inner header; the Section above names it.
 */
export function Panel({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('min-w-0 overflow-hidden rounded-lg border bg-card text-card-foreground', className)}
      {...props}
    />
  );
}
