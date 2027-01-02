import { useCallback, useState } from 'react';
import { Download, Edit3, History, Key, MoreHorizontal, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { TableRowSkeleton } from '../ui/skeletons';
import { EmptyState } from '../page/EmptyState';
import { Section } from '../page/Section';
import { TablePanel } from '../page/TablePanel';

import { KeyHistorySheet } from './KeyHistorySheet';
import type { KVEntry } from './types';
import { WriteOnly } from '../page/WriteOnly';

interface KeyValueTableProps {
  entries: KVEntry[];
  filteredEntries: KVEntry[];
  buckets: string[];
  loading: boolean;
  searchTerm: string;
  selectedBucket: string;
  onSearchChange: (term: string) => void;
  onBucketFilterChange: (bucket: string) => void;
  onEdit: (entry: KVEntry) => void;
  onDelete: (key: string, bucket: string) => Promise<void>;
  /** Writes an older value back as a new revision. */
  onRestore: (entry: KVEntry, value: string) => Promise<void>;
}

const COLUMNS = ['Key', 'Value', 'Bucket', 'Revision', 'Updated'];

export function KeyValueTable({
  entries, filteredEntries, buckets, loading, searchTerm, selectedBucket,
  onSearchChange, onBucketFilterChange, onEdit, onDelete, onRestore,
}: KeyValueTableProps) {
  const [toDelete, setToDelete] = useState<KVEntry | null>(null);
  const [historyOf, setHistoryOf] = useState<KVEntry | null>(null);

  const handleExport = useCallback(() => {
    const exportData = filteredEntries.reduce((acc, entry) => {
      acc[`${entry.bucket}.${entry.key}`] = {
        value: entry.value,
        revision: entry.revision,
        created: entry.created.toISOString(),
        updated: entry.updated.toISOString(),
      };
      return acc;
    }, {} as Record<string, unknown>);

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kv-store-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast.success('Key-value data exported successfully');
  }, [filteredEntries]);

  const hasFilter = searchTerm !== '' || selectedBucket !== 'all';
  const refreshing = loading && entries.length > 0;

  return (
    <Section
      title="Keys"
      meta={filteredEntries.length}
      actions={
        <>
          {refreshing && (
            <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-label="Refreshing" />
          )}
          <Button variant="outline" size="sm" onClick={handleExport} disabled={filteredEntries.length === 0}>
            <Download className="mr-1.5 h-4 w-4" /> Export
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Search keys or values…"
            aria-label="Search keys or values"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-8"
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="bucket-filter" className="whitespace-nowrap text-sm text-muted-foreground">Bucket</Label>
          <select
            id="bucket-filter"
            value={selectedBucket}
            onChange={(e) => onBucketFilterChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All buckets</option>
            {buckets.map(bucket => <option key={bucket} value={bucket}>{bucket}</option>)}
          </select>
        </div>
      </div>

      <TablePanel>
        {!loading && filteredEntries.length === 0 ? (
          <EmptyState
            icon={Key}
            title={hasFilter ? 'No matching keys' : 'No keys yet'}
            description={hasFilter ? 'Try adjusting your search or bucket filter.' : 'Create your first key-value pair to get started.'}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((c) => <TableHead key={c}>{c}</TableHead>)}
                <TableHead className="w-20"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && entries.length === 0
                ? Array.from({ length: 4 }).map((_, i) => <TableRowSkeleton key={i} columns={COLUMNS.length + 1} />)
                : filteredEntries.map((entry) => (
                  <TableRow key={`${entry.bucket}-${entry.key}`}>
                    <TableCell className="font-mono text-[13px] font-medium">{entry.key}</TableCell>
                    <TableCell className="max-w-xs">
                      <div className="truncate" title={entry.value}>{entry.value}</div>
                    </TableCell>
                    <TableCell>{entry.bucket}</TableCell>
                    <TableCell className="text-muted-foreground">v{entry.revision}</TableCell>
                    <TableCell className="text-muted-foreground">{entry.updated.toLocaleDateString()}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-0.5">
                        <WriteOnly>
                          <Button variant="ghost" size="icon" className="size-8" onClick={() => onEdit(entry)}
                            aria-label={`Edit ${entry.key}`} title="Edit">
                            <Edit3 className="h-4 w-4" />
                          </Button>
                        </WriteOnly>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${entry.key}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setHistoryOf(entry)}>
                              <History className="h-4 w-4" />History
                            </DropdownMenuItem>
                            <WriteOnly>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(entry)}>
                                <Trash2 className="h-4 w-4" />Delete key…
                              </DropdownMenuItem>
                            </WriteOnly>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
      </TablePanel>

      {historyOf && (
        <KeyHistorySheet
          key={JSON.stringify([historyOf.bucket, historyOf.key])}
          entry={historyOf} onClose={() => setHistoryOf(null)} onRestore={onRestore}
        />
      )}

      <Dialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete key</DialogTitle>
            <DialogDescription>
              Delete key &ldquo;{toDelete?.key}&rdquo; from bucket &ldquo;{toDelete?.bucket}&rdquo;? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="destructive"
              onClick={() => { if (toDelete) void onDelete(toDelete.key, toDelete.bucket); setToDelete(null); }}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
