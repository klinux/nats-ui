import { useState } from 'react';
import { RefreshCw, Search, Trash2 } from 'lucide-react';

import { Panel } from '../page/Panel';
import { WriteOnly } from '../page/WriteOnly';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { TopicSkeleton } from '../ui/skeletons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { cn } from '@/lib/utils';
import { formatBytes } from '../../lib/format';
import type { ObjectStoreBucket } from '../../services/api-client';

interface BucketListProps {
  buckets: ObjectStoreBucket[];
  selectedBucket: string | null;
  isLoading: boolean;
  onSelect: (name: string) => void;
  onRefresh: () => void;
  onDeleteBucket: (name: string) => void;
}

export function BucketList({
  buckets,
  selectedBucket,
  isLoading,
  onSelect,
  onRefresh,
  onDeleteBucket,
}: BucketListProps) {
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const filtered = search.trim()
    ? buckets.filter((b) =>
        b.name.toLowerCase().includes(search.toLowerCase()),
      )
    : buckets;

  return (
    <Panel className="flex flex-1 flex-col">
      <div className="flex-shrink-0 space-y-2 border-b p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Buckets <span className="ml-1 font-normal text-muted-foreground tabular">{buckets.length}</span>
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Refresh buckets"
            title="Refresh buckets"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Filter buckets…"
            aria-label="Filter buckets"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="h-full space-y-0.5 overflow-y-auto p-2">
          {isLoading && buckets.length === 0 ? (
            Array.from({ length: 5 }).map((_, i) => <TopicSkeleton key={i} />)
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              {search ? 'No buckets match filter' : 'No buckets found'}
            </p>
          ) : (
            filtered.map((bucket) => {
              const isSelected = selectedBucket === bucket.name;
              return (
                <div key={bucket.name} className="flex items-center gap-1">
                  <button
                    className={cn(
                      'flex-1 text-left rounded-md border px-3 py-2 transition-colors',
                      isSelected
                        ? 'bg-accent text-accent-foreground border-transparent'
                        : 'hover:bg-muted/60 border-transparent',
                    )}
                    onClick={() => onSelect(bucket.name)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs truncate flex-1">
                        {bucket.name}
                      </span>
                      {bucket.sealed && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                          Sealed
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-1">
                      <span>{formatBytes(bucket.size)}</span>
                      <span className="text-muted-foreground/50">·</span>
                      <span>{bucket.chunks} chunks</span>
                    </div>
                  </button>
                  <WriteOnly>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setDeleteTarget(bucket.name)}
                      aria-label={`Delete bucket ${bucket.name}`}
                      title="Delete bucket"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </WriteOnly>
                </div>
              );
            })
          )}
        </div>
      </div>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete bucket</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete bucket &quot;{deleteTarget}&quot;?
              This will permanently delete all objects and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) onDeleteBucket(deleteTarget);
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
