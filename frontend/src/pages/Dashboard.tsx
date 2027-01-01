import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Activity,
  MessageSquare,
  Users,
  TrendingUp,
  Clock,
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { useNats } from '../hooks/useNats';
import { fetchNatsInfo, fetchNatsConnections, fetchJetStreamInfo } from '../services/nats-service';
import { MetricCardSkeleton } from '../components/ui/skeletons';
import { formatBytes, parseUptimeToSeconds, formatUptimeFromSeconds } from '../lib/format';
import { MetricCard } from '../components/dashboard/MetricCard';
import { ThroughputHero } from '../components/dashboard/ThroughputHero';
import { pushSample, rates, type Sample } from '../lib/series';
import { ServerInfo } from '../components/dashboard/ServerInfo';
import { DisconnectedView } from '../components/dashboard/DisconnectedView';
import { ConnectionStatusCard } from '../components/dashboard/ConnectionStatusCard';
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

  return (
    <div className="flex-1 space-y-4">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
      </div>

      {/* Connection Status */}
      <ConnectionStatusCard status={status} error={error} />

      {/* Throughput leads; the rest is context for it. */}
      {initialLoading && loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <MetricCardSkeleton />
          <MetricCardSkeleton />
          <MetricCardSkeleton />
          <MetricCardSkeleton />
        </div>
      ) : (
        <div className="space-y-4">
          <ThroughputHero rate={rate} history={rateHistory} total={metrics.messages} />

          <div className="grid gap-4 md:grid-cols-3">
            <MetricCard
              title="Active Connections"
              value={metrics.connections}
              description="Current client connections"
              icon={<Users className="h-4 w-4 text-muted-foreground" />}
            />
            <MetricCard
              title="Subscriptions"
              value={metrics.subscriptions}
              description="Total active subscriptions"
              icon={<MessageSquare className="h-4 w-4 text-muted-foreground" />}
            />
            <MetricCard
              title="Uptime"
              value={metrics.uptime}
              description="Server uptime"
              icon={<Clock className="h-4 w-4 text-muted-foreground" />}
            />
          </div>
        </div>
      )}

      {/* What needs attention: is the server fit, and is JetStream filling up. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <HealthCard
          health={health}
          jetStreamEnabled={jetStream ? jetStream.enabled : null}
          slowConsumers={serverInfo ? safeCount(serverInfo.slow_consumers) : null}
        />
        <JetStreamUsageCard summary={jetStream} unavailable={!initialLoading} />
      </div>

      {/* Data Transfer */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Data In
            </CardTitle>
            <CardDescription>
              Total data received by the server
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.bytesIn}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 rotate-180" />
              Data Out
            </CardTitle>
            <CardDescription>
              Total data sent by the server
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.bytesOut}</div>
          </CardContent>
        </Card>
      </div>

      <ServerInfo serverInfo={serverInfo} />

      {loading && (
        <div className="text-center text-muted-foreground">
          <Activity className="h-4 w-4 animate-spin inline-block mr-2" />
          Refreshing metrics...
        </div>
      )}
    </div>
  );
}
