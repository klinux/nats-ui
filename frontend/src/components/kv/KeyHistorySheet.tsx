import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';

import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog';
import { useCanWrite } from '@/hooks/useCanWrite';
import { EmptyState } from '../page/EmptyState';
import { fetchKVHistory, type KVRevision } from '../../services/kv-history';
import { ValueDiff } from './ValueDiff';
import type { KVEntry } from './types';

interface KeyHistorySheetProps {
  /** The key whose history is shown; null closes the sheet. */
  entry: KVEntry | null;
  onClose: () => void;
  /** Writes value as a new revision of the key. */
  onRestore: (entry: KVEntry, value: string) => Promise<void>;
}

const OPERATION_LABEL: Record<KVRevision['operation'], string> = {
  PUT: 'Put', DEL: 'Deleted', PURGE: 'Purged',
};

/**
 * Every revision the bucket keeps for a key. An older value can be compared
 * with the current one and restored, which writes it again as a new revision:
 * history is never rewritten.
 */
export function KeyHistorySheet({ entry, onClose, onRestore }: KeyHistorySheetProps) {
  const canWrite = useCanWrite();
  const [revisions, setRevisions] = useState<KVRevision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [compared, setCompared] = useState<KVRevision | null>(null);
  const [toRestore, setToRestore] = useState<KVRevision | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const load = useCallback(async (target: KVEntry) => {
    setError(null);
    try {
      setRevisions(await fetchKVHistory(target.bucket, target.key));
    } catch (err) {
      setRevisions(null);
      setError(err instanceof Error ? err.message : 'Could not load the history');
    }
  }, []);

  useEffect(() => {
    setRevisions(null);
    setCompared(null);
    if (entry) void load(entry);
  }, [entry, load]);

  const current = revisions?.[0];

  const restore = async () => {
    if (!canWrite || !entry || !toRestore) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      await onRestore(entry, toRestore.value);
      setToRestore(null);
      setCompared(null);
      await load(entry);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Sheet open={entry !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle className="font-mono">{entry?.key}</SheetTitle>
          <SheetDescription>
            History in bucket &ldquo;{entry?.bucket}&rdquo;.
            {canWrite && ' Restoring writes the old value as a new revision.'}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 p-4">
          {error ? (
            <p role="alert" className="rounded-md bg-state-crit-soft px-3 py-2 text-sm text-state-crit-on-soft">
              Could not load the history: {error}
            </p>
          ) : revisions === null ? (
            <p role="status" className="text-sm text-muted-foreground">Loading history…</p>
          ) : revisions.length === 0 ? (
            <EmptyState icon={History} title="No history" description="The bucket keeps no revisions of this key." />
          ) : (
            <ol className="divide-y rounded-lg border">
              {revisions.map((rev) => {
                const isCurrent = rev === current && rev.operation === 'PUT';
                const isOlderValue = rev.operation === 'PUT' && !isCurrent;
                return (
                  <li key={rev.revision} className="space-y-3 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-mono text-sm font-medium">v{rev.revision}</span>
                      {isCurrent && <Badge variant="secondary">Current</Badge>}
                      {rev.operation !== 'PUT' && (
                        <Badge variant="outline" className="text-muted-foreground">{OPERATION_LABEL[rev.operation]}</Badge>
                      )}
                      <time className="text-xs text-muted-foreground" dateTime={rev.created}>
                        {new Date(rev.created).toLocaleString()}
                      </time>
                      {isOlderValue && (
                        <div className="ml-auto flex gap-1">
                          <Button
                            variant="ghost" size="sm" aria-label={`Compare v${rev.revision} with current`}
                            aria-pressed={compared === rev}
                            onClick={() => setCompared(compared === rev ? null : rev)}
                          >
                            Compare
                          </Button>
                          {canWrite && (
                            <Button
                              variant="outline" size="sm" aria-label={`Restore v${rev.revision}`}
                              onClick={() => setToRestore(rev)}
                            >
                              Restore
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                    {rev.operation === 'PUT' && compared !== rev && (
                      <p className="truncate font-mono text-xs text-muted-foreground" title={rev.value}>{rev.value}</p>
                    )}
                    {compared === rev && entry && (
                      <ValueDiff
                        before={rev.value}
                        after={current?.operation === 'PUT' ? current.value : ''}
                        label={`Changes from v${rev.revision} to current`}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </SheetContent>

      <AlertDialog
        open={canWrite && toRestore !== null}
        onOpenChange={(open) => { if (!open) { setToRestore(null); setRestoreError(null); } }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore v{toRestore?.revision}?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{entry?.key}&rdquo; gets the value it had at v{toRestore?.revision}, written as a new
              revision. The current value stays in the history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {restoreError && (
            <p role="alert" className="rounded-md bg-state-crit-soft px-3 py-2 text-sm text-state-crit-on-soft">
              Restore failed: {restoreError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoring}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoring}
              onClick={(e) => { e.preventDefault(); void restore(); }}
            >
              Restore this value
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
