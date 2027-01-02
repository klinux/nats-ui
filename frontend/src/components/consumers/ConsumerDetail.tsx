import { useState, useCallback } from 'react';
import { Users, Pause, Play } from 'lucide-react';

import { Panel } from '../page/Panel';
import { Section } from '../page/Section';
import { StatStrip } from '../page/StatStrip';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import { PullMessagesSection } from './PullMessagesSection';
import { toast } from 'sonner';
import { pauseConsumer, resumeConsumer } from '../../services/api-client';
import { fetchNextMessages, type PulledMessage } from '../../services/api-client-extended';
import { lagBadgeVariant, lagDotClass, lagLabel as describeLag } from '../../lib/lag';
import { WriteOnly } from '../page/WriteOnly';

export interface Consumer {
  name: string;
  stream: string;
  subject: string;
  deliverPolicy: 'all' | 'last' | 'new' | 'by_start_sequence' | 'by_start_time';
  ackPolicy: 'none' | 'all' | 'explicit';
  replayPolicy: 'instant' | 'original';
  maxDeliver: number;
  delivered: number;
  acknowledged: number;
  pending: number;
  redelivered: number;
  numWaiting: number;
  paused: boolean;
  created: Date;
  lastActivity: Date;
  isActive: boolean;
}

interface ConsumerDetailProps {
  consumer: Consumer;
  onClose: () => void;
  onRefresh: () => void;
  getActivityStatus: (lastActivity: Date) => { status: string; color: string };
}

export function ConsumerDetail({ consumer, onClose, onRefresh, getActivityStatus }: ConsumerDetailProps) {
  const [loading, setLoading] = useState(false);
  const [batchSize, setBatchSize] = useState(1);
  const [pulledMessages, setPulledMessages] = useState<PulledMessage[]>([]);
  const [ackOnPull, setAckOnPull] = useState(false);
  const [pulling, setPulling] = useState(false);

  const handlePause = useCallback(async () => {
    setLoading(true);
    try {
      await pauseConsumer(consumer.stream, consumer.name);
      toast.success(`Consumer ${consumer.name} paused`);
      onRefresh();
    } catch (err) {
      toast.error(`Failed to pause consumer: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  }, [consumer.stream, consumer.name, onRefresh]);

  const handleResume = useCallback(async () => {
    setLoading(true);
    try {
      await resumeConsumer(consumer.stream, consumer.name);
      toast.success(`Consumer ${consumer.name} resumed`);
      onRefresh();
    } catch (err) {
      toast.error(`Failed to resume consumer: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  }, [consumer.stream, consumer.name, onRefresh]);

  const handlePull = useCallback(async () => {
    setPulling(true);
    try {
      const msgs = await fetchNextMessages(consumer.stream, consumer.name, batchSize, ackOnPull);
      setPulledMessages(msgs);
      if (msgs.length === 0) {
        toast.info('No messages available');
      }
    } catch (err) {
      toast.error(`Failed to pull messages: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setPulling(false);
    }
  }, [consumer.stream, consumer.name, batchSize, ackOnPull]);

  const activity = getActivityStatus(consumer.lastActivity);
  const lagColor = lagDotClass(consumer.pending);
  const lagLabel = describeLag(consumer.pending);

  return (
    <Sheet open onOpenChange={() => onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-x-hidden p-0 sm:w-1/2 sm:max-w-none"
      >
        <SheetHeader className="border-b">
          <SheetTitle className="flex min-w-0 items-center gap-2 pr-6">
            <Users className="h-5 w-5 shrink-0" />
            {consumer.paused ? (
              <Badge className="bg-state-warn text-background shrink-0">Paused</Badge>
            ) : (
              <Badge className="bg-state-ok text-background shrink-0">Active</Badge>
            )}
            <span className="min-w-0 flex-1 truncate" title={consumer.name}>Consumer: {consumer.name}</span>
          </SheetTitle>
          <SheetDescription>
            Detailed information and statistics for this consumer
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
          <MetricsGrid consumer={consumer} />
          <LagIndicator lagColor={lagColor} lagLabel={lagLabel} pending={consumer.pending} />
          <ConfigAndTimestamps consumer={consumer} activity={activity} />

          {/* Pull Messages */}
          <WriteOnly>
            <PullMessagesSection
              batchSize={batchSize}
              onBatchSizeChange={setBatchSize}
              onPull={handlePull}
              pulling={pulling}
              messages={pulledMessages}
              ack={ackOnPull}
              onAckChange={setAckOnPull}
            />
          </WriteOnly>
        </div>

        {/* Actions */}
        <WriteOnly>
          <div className="flex items-center gap-3 border-t p-4">
            {consumer.paused ? (
              <Button onClick={handleResume} disabled={loading} size="sm">
                <Play className="mr-2 h-4 w-4" />
                Resume Consumer
              </Button>
            ) : (
              <Button onClick={handlePause} disabled={loading} variant="secondary" size="sm">
                <Pause className="mr-2 h-4 w-4" />
                Pause Consumer
              </Button>
            )}
          </div>
        </WriteOnly>
      </SheetContent>
    </Sheet>
  );
}

function MetricsGrid({ consumer }: { consumer: Consumer }) {
  return (
    <StatStrip
      stats={[
        { label: 'Delivered', value: consumer.delivered.toLocaleString() },
        { label: 'Acknowledged', value: consumer.acknowledged.toLocaleString() },
        { label: 'Pending', value: consumer.pending.toLocaleString(), tone: consumer.pending > 0 ? 'text-state-warn' : undefined },
        { label: 'Redelivered', value: consumer.redelivered.toLocaleString(), tone: consumer.redelivered > 0 ? 'text-destructive' : undefined },
        { label: 'Waiting', value: consumer.numWaiting.toLocaleString() },
      ]}
    />
  );
}

function LagIndicator({ lagColor, lagLabel, pending }: { lagColor: string; lagLabel: string; pending: number }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border">
      <div className={`w-3 h-3 rounded-full ${lagColor}`} />
      <span className="text-sm font-medium">Consumer lag</span>
      <Badge variant={lagBadgeVariant(pending)}>{lagLabel}</Badge>
      <span className="text-sm text-muted-foreground ml-auto">
        {pending.toLocaleString()} pending messages
      </span>
    </div>
  );
}

function ConfigAndTimestamps({ consumer, activity }: { consumer: Consumer; activity: { status: string; color: string } }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Section title="Configuration">
        <Panel className="space-y-2 p-4">
          <DetailRow
            label="Stream"
            value={
              <Badge variant="outline" className="max-w-full truncate" title={consumer.stream}>
                {consumer.stream}
              </Badge>
            }
          />
          <DetailRow label="Subject" value={consumer.subject} />
          <DetailRow label="Deliver policy" value={consumer.deliverPolicy} />
          <DetailRow label="Ack policy" value={consumer.ackPolicy} />
          <DetailRow label="Max deliver" value={String(consumer.maxDeliver)} />
        </Panel>
      </Section>
      <Section title="Timestamps">
        <Panel className="space-y-2 p-4">
          <DetailRow label="Created" value={consumer.created.toLocaleDateString()} />
          <DetailRow label="Last activity" value={consumer.lastActivity.toLocaleString()} />
          <DetailRow
            label="Status"
            value={
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${consumer.isActive ? activity.color : 'bg-state-crit'}`} />
                <span className="text-sm">{consumer.isActive ? 'Active' : 'Stopped'}</span>
              </div>
            }
          />
        </Panel>
      </Section>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center gap-2 min-w-0">
      <span className="text-sm text-muted-foreground shrink-0">{label}</span>
      {typeof value === 'string' ? (
        <span className="text-sm font-medium truncate text-right" title={value}>{value}</span>
      ) : (
        <div className="min-w-0 truncate text-right">{value}</div>
      )}
    </div>
  );
}
