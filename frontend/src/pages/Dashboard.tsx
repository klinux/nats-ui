import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Activity } from 'lucide-react';

import { PageHeader } from '../components/page/PageHeader';
import { Panel } from '../components/page/Panel';
import { StatStrip } from '../components/page/StatStrip';
import { useNats } from '../hooks/useNats';
import { fetchNatsInfo, fetchNatsConnections, fetchJetStreamInfo } from '../services/nats-service';
import { formatBytes, parseUptimeToSeconds, formatUptimeFromSeconds } from '../lib/format';
import { ThroughputHero } from '../components/dashboard/ThroughputHero';
import { pushSample, rates, type Sample } from '../lib/series';
import { ServerInfo } from '../components/dashboard/ServerInfo';
import { DisconnectedView } from '../components/dashboard/DisconnectedView';
import { HealthCard } from '../components/dashboard/HealthCard';
import { JetStreamUsageCard } from '../components/dashboard/JetStreamUsageCard';
import { fetchHealthCheck } from '../services/api-client-extended';
import { summarizeHealth } from '../lib/health';
import { summarizeJetStream } from '../lib/jetstream-usage';
import { safeCount } from '../lib/num';

/** How many polls the throughput sparkline remembers (~2.5 min at 5s). */
const MAX_SAMPLES = 30;

export default function Dashboard() {
  const { isConnected, status, error } = useNats();
  const [serverInfo, setServerInfo] = useState<Record<string, unknown> | null>(null);
  const [connections, setConnections] = useState<Record<string, unknown> | null>(null);
  const [jetStreamInfo, setJetStreamInfo] = useState<Record<string, unknown> | null>(null);
  const [healthz, setHealthz] = useState<unknown>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  // Read through a ref so fetchMetrics stays stable: depending on the state
  // directly rebuilt the callback, which tore down and recreated the polling
  // interval on the very first fetch.
  const initialLoadingRef = useRef(true);
  const [uptimeOffset, setUptimeOffset] = useState<number>(0);
  const [lastFetchTime, setLastFetchTime] = useState<number>(Date.now());
  const [currentTime, setCurrentTime] = useState<number>(Date.now());
  // in_msgs is cumulative, so throughput has to come from consecutive polls.
  const [msgSamples, setMsgSamples] = useState<Sample[]>([]);

  // Fetch real NATS metrics
  const fetchMetrics = useCallback(async () => {
    if (!isConnected) return;

    // Only show loading on initial load
    const isInitial = initialLoadingRef.current;
    if (isInitial) {
      setLoading(true);
    }

    try {
      const [info, conns, js, health] = await Promise.all([
        fetchNatsInfo(),
        fetchNatsConnections(),
        fetchJetStreamInfo(),
        // Kept apart from the others: a failed health check is itself the
        // finding to show, not a reason to drop the rest of the dashboard.
        fetchHealthCheck().then(
          (body) => ({ body, error: null }),
          (err: unknown) => ({ body: null, error: err instanceof Error ? err.message : 'Health check failed' }),
        ),
      ]);

      setServerInfo(info);
      setConnections(conns);
      setJetStreamInfo(js);
      setHealthz(health.body);
      setHealthError(health.error);

      if (typeof info?.in_msgs === 'number') {
        const inMsgs = info.in_msgs;
        setMsgSamples((prev) => pushSample(prev, { t: Date.now(), value: inMsgs }, MAX_SAMPLES));
      }

      // Update the uptime reference point
      if (info?.uptime && typeof info.uptime === 'string') {
        setUptimeOffset(parseUptimeToSeconds(info.uptime));
        setLastFetchTime(Date.now());
      }

      if (isInitial) {
        initialLoadingRef.current = false;
        setInitialLoading(false);
      }
    } catch (error) {
      console.error('Failed to fetch NATS metrics:', error);
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  }, [isConnected]);

  useEffect(() => {
    fetchMetrics();

    // Refresh metrics every 5 seconds when connected
    if (isConnected) {
      const interval = setInterval(fetchMetrics, 5000);
      return () => clearInterval(interval);
    }
  }, [fetchMetrics, isConnected]);

  // Update current time every second for real-time uptime
  useEffect(() => {
    if (isConnected) {
      const interval = setInterval(() => {
        setCurrentTime(Date.now());
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [isConnected]);

  // Calculate real-time uptime
  const getRealTimeUptime = (): string => {
    if (!uptimeOffset || !isConnected) return '0s';

    const elapsedSinceLastFetch = Math.floor((currentTime - lastFetchTime) / 1000);
    const currentUptimeSeconds = uptimeOffset + elapsedSinceLastFetch;

    return formatUptimeFromSeconds(currentUptimeSeconds);
  };

  const rateHistory = useMemo(() => rates(msgSamples), [msgSamples]);
  const rate = rateHistory.length > 0 ? rateHistory[rateHistory.length - 1] : 0;

  // Calculate metrics from real data
  const metrics = {
    connections: Array.isArray((connections as Record<string, unknown>)?.connections)
      ? ((connections as Record<string, unknown>).connections as unknown[]).length
      : 0,
    subscriptions: typeof serverInfo?.subscriptions === 'number' ? serverInfo.subscriptions : 0,
    messages: typeof serverInfo?.in_msgs === 'number' ? serverInfo.in_msgs : 0,
    bytesIn: serverInfo && typeof serverInfo.in_bytes === 'number'
      ? formatBytes(serverInfo.in_bytes)
      : '0 B',
    bytesOut: serverInfo && typeof serverInfo.out_bytes === 'number'
      ? formatBytes(serverInfo.out_bytes)
      : '0 B',
    uptime: getRealTimeUptime(),
  };

  const health = summarizeHealth(healthz, healthError);
  const jetStream = summarizeJetStream(jetStreamInfo);

  if (!isConnected) {
    return <DisconnectedView status={status} error={error} />;
  }

  const version = serverInfo?.version ? `NATS ${String(serverInfo.version)}` : null;
  // An unnamed server reports its ID as its name; showing it twice says nothing.
  const name = serverInfo?.server_name && serverInfo.server_name !== serverInfo.server_id
    ? String(serverInfo.server_name)
    : null;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={[version, name].filter(Boolean).join(' · ') || 'Overview of your NATS server'}
        actions={loading && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Activity className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Refreshing
          </span>
        )}
      />

      {initialLoading && loading ? (
        <Panel className="h-[180px] animate-pulse bg-muted/40" aria-label="Loading metrics" />
      ) : (
        <div className="space-y-4">
          <ThroughputHero rate={rate} history={rateHistory} total={metrics.messages} />
          <StatStrip
            stats={[
              { label: 'Connections', value: metrics.connections.toLocaleString() },
              { label: 'Subscriptions', value: metrics.subscriptions.toLocaleString() },
              { label: 'Uptime', value: metrics.uptime },
              { label: 'Data in', value: metrics.bytesIn },
              { label: 'Data out', value: metrics.bytesOut },
            ]}
          />
        </div>
      )}

      {/* What needs attention: is the server fit, and is JetStream filling up. */}
      <div className="grid gap-8 lg:grid-cols-2">
        <HealthCard
          health={health}
          jetStreamEnabled={jetStream ? jetStream.enabled : null}
          slowConsumers={serverInfo ? safeCount(serverInfo.slow_consumers) : null}
        />
        <JetStreamUsageCard summary={jetStream} unavailable={!initialLoading} />
      </div>

      <ServerInfo serverInfo={serverInfo} />
    </>
  );
}
