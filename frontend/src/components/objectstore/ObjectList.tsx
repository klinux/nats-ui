import { useState } from 'react';
import { Download, FileBox, Info, MoreHorizontal, Trash2, Upload } from 'lucide-react';

import { Button } from '../ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { TableRowSkeleton } from '../ui/skeletons';
import { EmptyState } from '../page/EmptyState';
import { TablePanel } from '../page/TablePanel';
import { formatBytes } from '../../lib/format';
import type { ObjectInfo } from '../../services/api-client';
import { WriteOnly } from '../page/WriteOnly';

interface ObjectListProps {
  bucketName: string;
  objects: ObjectInfo[];
  isLoading: boolean;
  onUpload: () => void;
  onDownload: (name: string) => void;
  onDelete: (name: string) => void;
  onInfo: (obj: ObjectInfo) => void;
}

const COLUMNS = ['Name', 'Size', 'Chunks', 'Modified'];

export function ObjectList({
  bucketName, objects, isLoading, onUpload, onDownload, onDelete, onInfo,
}: ObjectListProps) {
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  return (
    <TablePanel className="flex flex-1 flex-col">
      <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-semibold">
          <span className="font-mono">{bucketName}</span>
          <span className="ml-2 font-normal text-muted-foreground tabular">{objects.length} objects</span>
        </h2>
        <WriteOnly>
          <Button size="sm" onClick={onUpload}>
            <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload
          </Button>
        </WriteOnly>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {!isLoading && objects.length === 0 ? (
          <EmptyState icon={FileBox} title="No objects" description="Upload your first object to this bucket." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((c) => <TableHead key={c}>{c}</TableHead>)}
                <TableHead className="w-24"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && objects.length === 0
                ? Array.from({ length: 4 }).map((_, i) => <TableRowSkeleton key={i} columns={COLUMNS.length + 1} />)
                : objects.map((obj) => (
                  <TableRow key={obj.name}>
                    <TableCell className="font-mono text-[13px] font-medium">{obj.name}</TableCell>
                    <TableCell>{formatBytes(obj.size)}</TableCell>
                    <TableCell className="text-muted-foreground">{obj.chunks}</TableCell>
                    <TableCell className="text-muted-foreground">{new Date(obj.modified).toLocaleString()}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-0.5">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => onDownload(obj.name)}
                          aria-label={`Download ${obj.name}`} title="Download">
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => onInfo(obj)}
                          aria-label={`Info for ${obj.name}`} title="Object info">
                          <Info className="h-4 w-4" />
                        </Button>
                        <WriteOnly>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${obj.name}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(obj.name)}>
                                <Trash2 className="h-4 w-4" />Delete object…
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
        )}
      </div>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete object</DialogTitle>
            <DialogDescription>
              Delete &ldquo;{deleteTarget}&rdquo; from bucket &ldquo;{bucketName}&rdquo;? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) onDelete(deleteTarget);
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TablePanel>
  );
}
