import { useState, useCallback } from 'react';
import { Lock } from 'lucide-react';
import { Panel } from '../page/Panel';
import { GRID_DIVIDERS } from '../page/StatStrip';
import { cn } from '@/lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
  DialogFooter,
} from '../ui/dialog';
import { formatBytes } from '../../lib/format';
import { formatDuration, type StreamInfo } from './types';
import { sealStream } from '../../services/api-client-extended';
import { toast } from 'sonner';
import { WriteOnly } from '../page/WriteOnly';

interface StreamDetailProps {
  stream: StreamInfo | null;
  onClose: () => void;
  onRefresh?: () => void;
}

export function StreamDetail({ stream, onClose, onRefresh }: StreamDetailProps) {
  const [sealConfirmOpen, setSealConfirmOpen] = useState(false);
  const [sealing, setSealing] = useState(false);

  const handleSeal = useCallback(async () => {
    if (!stream) return;
    setSealing(true);
    try {
      await sealStream(stream.name);
      toast.success(`Stream "${stream.name}" sealed successfully`);
      setSealConfirmOpen(false);
      onRefresh?.();
    } catch (err) {
      toast.error(`Failed to seal stream: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setSealing(false);
    }
  }, [stream, onRefresh]);

  if (!stream) return null;

  return (
    <Dialog open={!!stream} onOpenChange={() => onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {stream.name}
            {stream.sealed && (
              <Badge className="bg-state-warn-soft text-state-warn-on-soft">
                <Lock className="h-3 w-3 mr-1" /> Sealed
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Stream configuration and current usage.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {stream.description && <p className="text-sm text-muted-foreground">{stream.description}</p>}

          <Panel>
            <dl className="grid sm:grid-cols-3">
              {[
                ['Messages', stream.messages.toLocaleString()],
                ['Size', formatBytes(stream.bytes)],
                ['Storage', stream.storage],
                ['Max messages', stream.maxMsgs.toLocaleString()],
                ['Max size', formatBytes(stream.maxBytes)],
                ['Max age', formatDuration(stream.maxAge)],
                ['Retention', stream.retention],
                ['Replicas', String(stream.replicas)],
                ['Consumers', String(stream.consumers)],
              ].map(([label, value]) => (
                <div key={label} className={cn("min-w-0 px-4 py-2.5", GRID_DIVIDERS)}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 truncate text-sm font-medium tabular">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>

          <dl className="space-y-3 text-sm">
            <NameList label="Subjects" names={stream.subjects} />
            {stream.mirror && <NameList label="Mirror" names={[stream.mirror]} />}
            {stream.sources && stream.sources.length > 0 && <NameList label="Sources" names={stream.sources} />}
          </dl>

          {/* Seal action */}
          {!stream.sealed && (
            <WriteOnly>
              <div className="flex items-center gap-3 border-t pt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSealConfirmOpen(true)}
                >
                  <Lock className="mr-2 h-4 w-4" />
                  Seal stream
                </Button>
                <span className="text-xs text-muted-foreground">
                  Sealing prevents further writes to this stream
                </span>
              </div>
            </WriteOnly>
          )}
        </div>
      </DialogContent>

      {/* Seal confirmation dialog */}
      <Dialog open={sealConfirmOpen} onOpenChange={setSealConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Seal stream</DialogTitle>
            <DialogDescription>
              Are you sure you want to seal stream &ldquo;{stream.name}&rdquo;?
              This action is irreversible. No new messages can be published to a sealed stream.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSealConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSeal}
              disabled={sealing}
              className="bg-state-warn text-background hover:bg-state-warn/90"
            >
              {sealing ? 'Sealing...' : 'Seal stream'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

function NameList({ label, names }: { label: string; names: string[] }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex flex-wrap gap-1.5">
        {names.map((name) => (
          <code key={name} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{name}</code>
        ))}
      </dd>
    </div>
  );
}
