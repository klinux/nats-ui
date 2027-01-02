import { useState } from 'react';
import { Eye, MoreHorizontal, Trash2 } from 'lucide-react';

import { Button } from '../ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Panel } from '../page/Panel';
import { Section } from '../page/Section';
import { WriteOnly } from '../page/WriteOnly';

interface BucketListProps {
  buckets: string[];
  onDeleteBucket: (bucket: string) => Promise<void>;
  /** Start watching a bucket; omitted while a watch is already open. */
  onWatch?: (bucket: string) => void;
}

export function BucketList({ buckets, onDeleteBucket, onWatch }: BucketListProps) {
  const [toDelete, setToDelete] = useState<string | null>(null);

  if (buckets.length === 0) {
    return null;
  }

  return (
    <Section title="Buckets" meta={buckets.length}>
      <Panel>
        <ul className="divide-y">
          {buckets.map((bucket) => (
            <li key={bucket} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="truncate text-sm font-medium">{bucket}</span>
              <div className="flex shrink-0 items-center gap-0.5">
                {onWatch && (
                  <Button variant="ghost" size="sm" onClick={() => onWatch(bucket)} aria-label={`Watch ${bucket}`}>
                    <Eye className="mr-1.5 h-3.5 w-3.5" /> Watch
                  </Button>
                )}
                <WriteOnly>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${bucket}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(bucket)}>
                        <Trash2 className="h-4 w-4" />Delete bucket…
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </WriteOnly>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <Dialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete bucket</DialogTitle>
            <DialogDescription>
              Delete bucket &ldquo;{toDelete}&rdquo;? This permanently deletes all keys in it and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="destructive"
              onClick={() => { if (toDelete) void onDeleteBucket(toDelete); setToDelete(null); }}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
