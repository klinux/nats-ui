import { useId, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface SectionProps {
  title: string;
  /** Shown after the title in muted text, e.g. a count. */
  meta?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * A titled block of a page. Sections are separated by space and a heading,
 * not by a box: the content (a table, a stat strip, a form) brings its own
 * surface when it needs one.
 */
export function Section({ title, meta, description, actions, className, children }: SectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={headingId} className="text-[15px] font-semibold">
            {title}
            {meta !== undefined && (
              <span className="ml-2 font-normal text-muted-foreground tabular">{meta}</span>
            )}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
