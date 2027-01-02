import { useState } from 'react';
import { Info, MoreHorizontal, Pencil, Trash2, Users } from 'lucide-react';

import { Button } from '../ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { TableRowSkeleton } from '../ui/skeletons';
import { EmptyState } from '../page/EmptyState';
import { TablePanel } from '../page/TablePanel';
import { lagStripeClass } from '../../lib/lag';
import { streamColor } from '../../lib/stream-color';
import { LagCell } from './LagCell';
import type { Consumer } from './ConsumerDetail';
import type { ConsumerRef } from './EditConsumerDialog';
import { WriteOnly } from '../page/WriteOnly';

const COLUMNS = ['Name', 'Stream', 'Subject', 'Status', 'Delivered', 'Pending', 'Redelivered', 'Last activity'];

interface ConsumerTableProps {
  consumers: Consumer[];
  loading: boolean;
  getActivityStatus: (lastActivity: Date) => { status: string; color: string };
  onSelect: (consumer: Consumer) => void;
  onDelete: (name: string, stream: string) => void;
  onEdit: (consumer: ConsumerRef) => void;
}

/**
 * A pull consumer with no outstanding pull requests is idle, which is normal;
 * the lag column is what says whether it is falling behind.
 */
export function StatusCell({ consumer, activityColor }: { consumer: Consumer; activityColor: string }) {
  const [dot, label] = consumer.paused
    ? ['bg-state-warn', 'Paused']
    : consumer.isActive
      ? [activityColor, 'Active']
      : ['bg-muted-foreground/50', 'Idle'];
  return (
    <span className="flex items-center gap-2">
      <span className={`size-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}

export function ConsumerTable({ consumers, loading, getActivityStatus, onSelect, onDelete, onEdit }: ConsumerTableProps) {
  const [toDelete, setToDelete] = useState<{ name: string; stream: string } | null>(null);

  if (!loading && consumers.length === 0) {
    return (
      <TablePanel>
        <EmptyState
          icon={Users}
          title="No consumers yet"
          description="Consumers will appear here once you create them."
        />
      </TablePanel>
    );
  }

  return (
    <>
      <TablePanel>
        <Table>
          <TableHeader>
            <TableRow>
              {COLUMNS.map((c) => <TableHead key={c}>{c}</TableHead>)}
              <TableHead className="w-20"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading
              ? Array.from({ length: 3 }).map((_, i) => <TableRowSkeleton key={i} columns={COLUMNS.length + 1} />)
              : consumers.map((consumer) => (
                <TableRow key={`${consumer.stream}/${consumer.name}`}>
                  <TableCell
                    className={`font-medium ${consumer.paused ? 'shadow-[inset_2px_0_0_var(--muted-foreground)]' : lagStripeClass(consumer.pending)}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(consumer)}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {consumer.name}
                    </button>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: streamColor(consumer.stream) }} aria-hidden />
                      {consumer.stream}
                    </span>
                  </TableCell>
                  <TableCell>
                    {consumer.subject
                      ? <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{consumer.subject}</code>
                      : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <StatusCell consumer={consumer} activityColor={getActivityStatus(consumer.lastActivity).color} />
                  </TableCell>
                  <TableCell>{consumer.delivered.toLocaleString()}</TableCell>
                  <TableCell><LagCell pending={consumer.pending} /></TableCell>
                  <TableCell>
                    <span className={consumer.redelivered > 0 ? 'font-medium text-destructive' : ''}>
                      {consumer.redelivered.toLocaleString()}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{consumer.lastActivity.toLocaleString()}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" className="size-8" onClick={() => onSelect(consumer)}
                        aria-label={`Details of ${consumer.name}`} title="Details">
                        <Info className="h-4 w-4" />
                      </Button>
                      <WriteOnly>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${consumer.name}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit({ stream: consumer.stream, name: consumer.name })}>
                              <Pencil className="h-4 w-4" />Edit consumer…
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive"
                              onSelect={() => setToDelete({ name: consumer.name, stream: consumer.stream })}>
                              <Trash2 className="h-4 w-4" />Delete consumer…
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </WriteOnly>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </TablePanel>

      <Dialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete consumer</DialogTitle>
            <DialogDescription>
              Delete consumer &ldquo;{toDelete?.name}&rdquo; from stream &ldquo;{toDelete?.stream}&rdquo;? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="destructive"
              onClick={() => { if (toDelete) onDelete(toDelete.name, toDelete.stream); setToDelete(null); }}>
              Delete consumer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
