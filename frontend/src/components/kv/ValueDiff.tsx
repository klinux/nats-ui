import { useId } from 'react';

import { cn } from '@/lib/utils';
import { diffLines, formatForDiff } from '../../lib/diff';

interface ValueDiffProps {
  before: string;
  after: string;
  /** Names the region for screen readers, e.g. "Changes from v2 to current". */
  label: string;
}

const MARK = { same: ' ', add: '+', del: '−' } as const;
const TONE = {
  same: 'text-muted-foreground',
  add: 'bg-state-ok-soft text-state-ok-on-soft',
  del: 'bg-state-crit-soft text-state-crit-on-soft',
} as const;

/** A line diff of two values, JSON pretty-printed first. */
export function ValueDiff({ before, after, label }: ValueDiffProps) {
  const id = useId();
  const lines = diffLines(formatForDiff(before), formatForDiff(after));
  const changed = lines.some((l) => l.kind !== 'same');

  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h3 id={id} className="text-xs font-medium text-muted-foreground">{label}</h3>
      {!changed ? (
        <p className="text-sm text-muted-foreground">Same value as the current one.</p>
      ) : (
        <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 py-1.5 font-mono text-xs leading-5">
          {lines.map((line, i) => (
            <div key={i} className={cn('flex gap-2 px-2', TONE[line.kind])}>
              <span aria-hidden className="w-3 shrink-0 select-none">{MARK[line.kind]}</span>
              <span data-kind={line.kind} className="whitespace-pre-wrap break-all">{line.text}</span>
            </div>
          ))}
        </pre>
      )}
    </section>
  );
}
