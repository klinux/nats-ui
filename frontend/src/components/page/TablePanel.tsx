import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';
import { Panel } from './Panel';

/**
 * A Panel that sets the house style for the shadcn Table inside it: a quiet
 * header band, roomier cells, numbers in tabular figures. The ui/ primitives
 * stay untouched; the look is applied from here so every table matches.
 */
export function TablePanel({ className, ...props }: ComponentProps<'div'>) {
  return (
    <Panel
      className={cn(
        '[&_thead]:bg-muted/50',
        '[&_th]:h-9 [&_th]:px-4 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground',
        '[&_td]:px-4 [&_td]:py-2.5 [&_td]:tabular',
        '[&_tbody_tr:hover]:bg-muted/40',
        className,
      )}
      {...props}
    />
  );
}
