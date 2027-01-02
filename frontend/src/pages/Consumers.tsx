import { useState, useCallback, useEffect, useRef } from 'react';

import { WriteOnly } from '../components/page/WriteOnly';
import { PageHeader } from '../components/page/PageHeader';
import { StatStrip } from '../components/page/StatStrip';
import { useNats } from '../hooks/useNats';
import { toast } from 'sonner';
import { lagLevel } from '../lib/lag';
import { ConsumerDetail } from '../components/consumers/ConsumerDetail';
import { ConsumerTable } from '../components/consumers/ConsumerTable';
import { CreateConsumerDialog } from '../components/consumers/CreateConsumerDialog';
import { EditConsumerDialog, type ConsumerRef } from '../components/consumers/EditConsumerDialog';
import type { Consumer } from '../components/consumers/ConsumerDetail';

function convertJetStreamConsumer(jsData: Record<string, unknown>): Consumer {
  const config = (jsData.config as Record<string, unknown>) || {};
  const delivered = (jsData.delivered as Record<string, unknown>) || {};
  const ackFloor = (jsData.ack_floor as Record<string, unknown>) || {};

  return {
    name: (config.name as string) || (jsData.name as string) || '',
    stream: (jsData.stream_name as string) || '',
    subject: (config.filter_subject as string) || '',
    deliverPolicy: ((config.deliver_policy as string) || 'all') as Consumer['deliverPolicy'],
    ackPolicy: ((config.ack_policy as string) || 'explicit') as Consumer['ackPolicy'],
    replayPolicy: ((config.replay_policy as string) || 'instant') as Consumer['replayPolicy'],
    maxDeliver: (config.max_deliver as number) || 0,
    delivered: (delivered.consumer_seq as number) || 0,
    acknowledged: (ackFloor.consumer_seq as number) || 0,
    pending: (jsData.num_pending as number) || 0,
    redelivered: (jsData.num_redelivered as number) || 0,
    numWaiting: (jsData.num_waiting as number) || 0,
    paused: (jsData.paused as boolean) || false,
    created: new Date((jsData.created as string | number) || Date.now()),
    lastActivity: delivered.last_active ? new Date(delivered.last_active as string | number) : new Date(),
    isActive: (jsData.push_bound as boolean) || (jsData.num_waiting as number) > 0,
  };
}

function getActivityStatus(lastActivity: Date) {
  const diffMinutes = (Date.now() - lastActivity.getTime()) / (1000 * 60);
  if (diffMinutes < 5) return { status: 'active', color: 'bg-state-ok' };
  if (diffMinutes < 30) return { status: 'idle', color: 'bg-state-warn' };
  return { status: 'stale', color: 'bg-muted-foreground' };
}

export function Consumers() {
  const { connection, isConnected } = useNats();
  const [consumers, setConsumers] = useState<Consumer[]>([]);
  const [selectedConsumer, setSelectedConsumer] = useState<Consumer | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [editing, setEditing] = useState<ConsumerRef | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const prevPendingRef = useRef<Map<string, number>>(new Map());

  const fetchConsumers = useCallback(async () => {
    if (!isConnected || !connection) return;
    try {
      // One aggregated request: walking streams here meant N+1 sequential
      // calls every 10 seconds, enough on its own to hit the rate limit.
      const data = await connection.jetstream.listAllConsumers();
      const converted = data.map(convertJetStreamConsumer);
      // Check lag thresholds and notify
      const prev = prevPendingRef.current;
      for (const c of converted) {
        const prevPending = prev.get(c.name) ?? 0;
        const level = lagLevel(c.pending);
        // Warn on the crossing, not on every poll while it stays bad.
        if (level !== lagLevel(prevPending)) {
          if (level === 'crit') {
            toast.error(`Consumer "${c.name}" lag critical: ${c.pending.toLocaleString()} pending`, { duration: 8000 });
          } else if (level === 'warn') {
            toast.warning(`Consumer "${c.name}" lag high: ${c.pending.toLocaleString()} pending`, { duration: 5000 });
          }
        }
        prev.set(c.name, c.pending);
      }
      // Worst first: the reason to open this page is the consumer that is behind.
      converted.sort((a, b) => b.pending - a.pending);
      setConsumers(converted);
    } catch (error) {
      console.error('Failed to fetch consumers:', error);
      toast.error('Failed to fetch consumers');
    } finally {
      setInitialLoading(false);
    }
  }, [isConnected, connection]);

  const handleDeleteConsumer = useCallback(async (consumerName: string, streamName: string) => {
    if (!connection) { toast.error('Not connected to NATS server'); return; }
    try {
      await connection.jetstream.deleteConsumer(streamName, consumerName);
      toast.success(`Consumer ${consumerName} deleted`);
      await fetchConsumers();
    } catch (err) {
      toast.error(`Failed to delete consumer: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }, [connection, fetchConsumers]);

  useEffect(() => {
    fetchConsumers();
    if (isConnected) {
      const interval = setInterval(fetchConsumers, 10000);
      return () => clearInterval(interval);
    }
  }, [isConnected, fetchConsumers]);

  if (!isConnected) {
    return <PageHeader title="Consumers" description="Connect to a NATS server to manage JetStream consumers." />;
  }

  const sum = (pick: (c: Consumer) => number) => consumers.reduce((s, c) => s + pick(c), 0);
  const active = consumers.filter((c) => c.isActive).length;

  return (
    <>
      <PageHeader
        title="Consumers"
        description="Monitor and manage JetStream consumers"
        actions={<WriteOnly><CreateConsumerDialog onCreated={fetchConsumers} /></WriteOnly>}
      />

      <StatStrip
        stats={[
          { label: 'Consumers', value: consumers.length.toLocaleString(), hint: `${active.toLocaleString()} active` },
          { label: 'Delivered', value: sum((c) => c.delivered).toLocaleString(), hint: 'Across all consumers' },
          { label: 'Pending', value: sum((c) => c.pending).toLocaleString(), hint: 'Awaiting acknowledgment' },
          { label: 'Redelivered', value: sum((c) => c.redelivered).toLocaleString(), hint: 'Delivered more than once' },
        ]}
      />

      <ConsumerTable
        consumers={consumers}
        loading={initialLoading}
        getActivityStatus={getActivityStatus}
        onSelect={setSelectedConsumer}
        onDelete={handleDeleteConsumer}
        onEdit={(ref) => { setEditing(ref); setIsEditOpen(true); }}
      />

      <EditConsumerDialog open={isEditOpen} target={editing} onOpenChange={setIsEditOpen} onSaved={fetchConsumers} />

      {selectedConsumer && (
        <ConsumerDetail consumer={selectedConsumer} onClose={() => setSelectedConsumer(null)}
          onRefresh={fetchConsumers} getActivityStatus={getActivityStatus} />
      )}
    </>
  );
}
