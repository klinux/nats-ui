import { useState, useEffect, useCallback } from 'react';
import { PageHeader } from '../components/page/PageHeader';
import { StatStrip } from '../components/page/StatStrip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { useNats } from '../hooks/useNats';
import { fetchNatsInfo, fetchNatsConnections, fetchJetStreamInfo } from '../services/nats-service';
import { subjectTracker } from '../services/subject-tracker';
import type { NatsServerInfo, NatsConnectionInfo, JetStreamInfo, SubjectData, TimeSeriesDataPoint } from '../types/monitoring';
import { formatBytes, formatUptime } from '../lib/format';

import { useChartColors } from '../components/monitoring/useChartColors';
import { PerformanceTab } from '../components/monitoring/PerformanceTab';
import { SystemTab } from '../components/monitoring/SystemTab';
import { ConnectionsTab } from '../components/monitoring/ConnectionsTab';
import { SubjectsTab } from '../components/monitoring/SubjectsTab';

const SUBJECT_COLORS = ['#8884d8', '#82ca9d', '#ffc658', '#ff7c7c', '#8dd1e1', '#d084d8', '#ffb347', '#87ceeb', '#98fb98', '#dda0dd'];

function buildSubjectData(subjects: Array<{ subject: string; messageCount: number; lastMessage?: string }>): SubjectData[] {
  return subjects.map((subject, index) => ({
    subject: subject.subject || 'Unknown',
    messageCount: Number(subject.messageCount || 0),
    lastMessage: subject.lastMessage || '',
    name: subject.subject && subject.subject.length > 15 ? subject.subject.substring(0, 15) + '...' : subject.subject || 'Unknown',
    messages: Number(subject.messageCount || 0),
    color: SUBJECT_COLORS[index % SUBJECT_COLORS.length],
  }));
}

export function Monitoring() {
  const { isConnected } = useNats();
  const colors = useChartColors();
  const [serverInfo, setServerInfo] = useState<NatsServerInfo | null>(null);
  const [connections, setConnections] = useState<NatsConnectionInfo | null>(null);
  const [jetStreamInfo, setJetStreamInfo] = useState<JetStreamInfo | null>(null);
  const [subjectData, setSubjectData] = useState<SubjectData[]>([]);
  const [timeSeriesData, setTimeSeriesData] = useState<TimeSeriesDataPoint[]>([]);
  const [, setLoading] = useState(false);

  const fetchMetrics = useCallback(async () => {
    if (!isConnected) return;

    setLoading(true);
    try {
      const [info, conns, js] = await Promise.all([fetchNatsInfo(), fetchNatsConnections(), fetchJetStreamInfo()]);

      setServerInfo(info as unknown as NatsServerInfo);
      setConnections(conns as unknown as NatsConnectionInfo);
      setJetStreamInfo(js as unknown as JetStreamInfo);

      setSubjectData(buildSubjectData(subjectTracker.getSubjects().slice(0, 10)));

      const inBytes = Number(info?.in_bytes) || 0;
      const outBytes = Number(info?.out_bytes) || 0;
      const newMetric: TimeSeriesDataPoint = {
        time: new Date().toLocaleTimeString(),
        messages: Number(info?.in_msgs) || 0,
        bytes: inBytes + outBytes,
        connections: Array.isArray(conns?.connections) ? conns.connections.length : 0,
        bytesIn: inBytes,
        bytesOut: outBytes,
        cpu: Math.round((Number(info?.cpu) || 0) * 100) / 100,
        memory: Number(info?.mem) || 0,
      };

      setTimeSeriesData(prev => [...prev.slice(-23), newMetric]);
    } catch (error) {
      console.error('Failed to fetch NATS metrics:', error);
    } finally {
      setLoading(false);
    }
  }, [isConnected]);

  useEffect(() => {
    if (!isConnected) return;
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 5000);
    return () => clearInterval(interval);
  }, [isConnected, fetchMetrics]);

  useEffect(() => {
    if (!isConnected) return;
    const unsubscribe = subjectTracker.subscribe(() => {
      setSubjectData(buildSubjectData(subjectTracker.getSubjects().slice(0, 10)));
    });
    return unsubscribe;
  }, [isConnected]);

  if (!isConnected) {
    return <PageHeader title="Monitoring" description="Connect to a NATS server to view real-time metrics." />;
  }

  return (
    <>
      <PageHeader
        title="Monitoring"
        description="Real-time server metrics, refreshed every 5 seconds"
        actions={
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-state-ok" aria-hidden />
            Live
          </span>
        }
      />

      <StatStrip
        stats={[
          { label: 'Messages processed', value: serverInfo?.in_msgs?.toLocaleString() || '0' },
          { label: 'Connections', value: (connections?.connections?.length || 0).toLocaleString() },
          { label: 'Data in', value: serverInfo ? formatBytes(serverInfo.in_bytes || 0) : '0 B' },
          { label: 'Uptime', value: serverInfo?.uptime ? formatUptime(serverInfo.uptime) : '0s' },
        ]}
      />

      <Tabs
        defaultValue={localStorage.getItem('nats-ui-monitoring-tab') || 'performance'}
        onValueChange={(v) => localStorage.setItem('nats-ui-monitoring-tab', v)}
        className="gap-4"
      >
        <TabsList>
          <TabsTrigger value="performance" className="px-3">Performance</TabsTrigger>
          <TabsTrigger value="connections" className="px-3">Connections</TabsTrigger>
          <TabsTrigger value="subjects" className="px-3">Subjects</TabsTrigger>
          <TabsTrigger value="system" className="px-3">System</TabsTrigger>
        </TabsList>

        <TabsContent value="performance">
          <PerformanceTab timeSeriesData={timeSeriesData} colors={colors} />
        </TabsContent>

        <TabsContent value="connections">
          <ConnectionsTab
            timeSeriesData={timeSeriesData}
            connections={connections}
            serverInfo={serverInfo}
            colors={colors}
          />
        </TabsContent>

        <TabsContent value="subjects">
          <SubjectsTab subjectData={subjectData} colors={colors} />
        </TabsContent>

        <TabsContent value="system">
          <SystemTab
            serverInfo={serverInfo}
            jetStreamInfo={jetStreamInfo}
            timeSeriesData={timeSeriesData}
            colors={colors}
            isConnected={isConnected}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
