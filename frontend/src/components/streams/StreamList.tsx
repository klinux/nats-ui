import { useState } from 'react';
import { Download, Eraser, Eye, GitBranch, Info, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';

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
import { TablePanel } from '../page/TablePanel';
import { formatBytes } from '../../lib/format';
import { streamColor } from '@/lib/stream-color';
import type { StreamInfo } from './types';
import { WriteOnly } from '../page/WriteOnly';

interface StreamListProps {
  streams: StreamInfo[];
  loading: boolean;
  onCreateOpen: () => void;
  onSelectStream: (stream: StreamInfo) => void;
  onViewMessages: (name: string) => void;
  onPurgeStream: (name: string, subject?: string) => Promise<void>;
  onDeleteStream: (name: string) => Promise<void>;
  onExportStream: (stream: StreamInfo) => void;
  onEditStream: (stream: StreamInfo) => void;
}

const COLUMNS = ['Name', 'Subjects', 'Messages', 'Size', 'Consumers', 'Storage', 'Created'];

export function StreamList({
  streams, loading, onCreateOpen, onSelectStream,
  onViewMessages, onPurgeStream, onDeleteStream, onExportStream, onEditStream,
}: StreamListProps) {
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [toPurge, setToPurge] = useState<string | null>(null);
  const [purgeSubject, setPurgeSubject] = useState('');

  const closePurge = () => { setToPurge(null); setPurgeSubject(''); };

  if (!loading && streams.length === 0) {
    return (
      <TablePanel>
        <EmptyState
          icon={GitBranch}
          title="No streams yet"
          description="A stream stores the messages published on its subjects."
          action={<WriteOnly><Button size="sm" onClick={onCreateOpen}><Plus className="mr-1.5 h-4 w-4" />Create stream</Button></WriteOnly>}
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
              <TableHead className="w-24"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading
              ? Array.from({ length: 3 }).map((_, i) => <TableRowSkeleton key={i} columns={COLUMNS.length + 1} />)
              : streams.map((stream) => (
                <TableRow key={stream.name}>
                  <TableCell className="font-medium">
                    <button
                      type="button"
                      onClick={() => onSelectStream(stream)}
                      className="flex items-center gap-2.5 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {/* Identity colour, stable per stream name. */}
                      <span className="size-2 shrink-0 rounded-full" style={{ background: streamColor(stream.name) }} aria-hidden />
                      {stream.name}
                    </button>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {stream.subjects.map((subject) => (
                        <code key={subject} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{subject}</code>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>{stream.messages.toLocaleString()}</TableCell>
                  <TableCell>{formatBytes(stream.bytes)}</TableCell>
                  <TableCell>{stream.consumers}</TableCell>
                  <TableCell className="text-muted-foreground">{stream.storage}</TableCell>
                  <TableCell className="text-muted-foreground">{stream.created.toLocaleDateString()}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" className="size-8" onClick={() => onViewMessages(stream.name)} aria-label={`Browse messages in ${stream.name}`} title="Browse messages">
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-8" onClick={() => onSelectStream(stream)} aria-label={`Details of ${stream.name}`} title="Details">
                        <Info className="h-4 w-4" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${stream.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <WriteOnly>
                            <DropdownMenuItem onSelect={() => onEditStream(stream)}>
                              <Pencil className="h-4 w-4" />Edit stream…
                            </DropdownMenuItem>
                          </WriteOnly>
                          <DropdownMenuItem onSelect={() => onExportStream(stream)}>
                            <Download className="h-4 w-4" />Export config
                          </DropdownMenuItem>
                          <WriteOnly>
                            <DropdownMenuItem onSelect={() => setToPurge(stream.name)}>
                              <Eraser className="h-4 w-4" />Purge messages…
                            </DropdownMenuItem>
                          </WriteOnly>
                          <WriteOnly>
                            <DropdownMenuSeparator />
                          </WriteOnly>
                          <WriteOnly>
                            <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(stream.name)}>
                              <Trash2 className="h-4 w-4" />Delete stream…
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
      </TablePanel>

      <Dialog open={toPurge !== null} onOpenChange={(open) => { if (!open) closePurge(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Purge stream</DialogTitle>
            <DialogDescription>
              Purge messages from stream &ldquo;{toPurge}&rdquo;. Optionally filter by subject.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="purge-subject">Subject filter (optional)</Label>
            <Input id="purge-subject" placeholder="e.g. orders.created"
              value={purgeSubject} onChange={(e) => setPurgeSubject(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Leave empty to purge all messages, or enter a subject to purge only matching messages.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closePurge}>Cancel</Button>
            <Button
              className="bg-state-warn text-background hover:bg-state-warn/90"
              onClick={async () => {
                if (toPurge) await onPurgeStream(toPurge, purgeSubject || undefined);
                closePurge();
              }}
            >
              {purgeSubject ? 'Purge matching' : 'Purge all'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete stream</DialogTitle>
            <DialogDescription>
              Delete stream &ldquo;{toDelete}&rdquo; and all its messages? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => { if (toDelete) void onDeleteStream(toDelete); setToDelete(null); }}
            >
              Delete stream
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
