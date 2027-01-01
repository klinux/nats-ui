import { ChartSection } from './ChartSection';
import { Section } from '../page/Section';
import { StatStrip } from '../page/StatStrip';
import type { ChartColors } from './useChartColors';
import type { NatsServerInfo, JetStreamInfo, TimeSeriesDataPoint } from '../../types/monitoring';
import { formatBytes } from '../../lib/format';
import { STATE_TEXT } from '../../lib/state';

interface SystemTabProps {
  serverInfo: NatsServerInfo | null;
  jetStreamInfo: JetStreamInfo | null;
  timeSeriesData: TimeSeriesDataPoint[];
  colors: ChartColors;
  isConnected: boolean;
}

export function SystemTab({ serverInfo, jetStreamInfo, timeSeriesData, colors, isConnected }: SystemTabProps) {
  const jetStreamOn = serverInfo?.jetstream !== undefined;

  return (
    <div className="space-y-8">
      <Section title="System status">
        <StatStrip
          stats={[
            { label: 'Server', value: isConnected ? 'Healthy' : 'Disconnected', tone: isConnected ? STATE_TEXT.ok : STATE_TEXT.crit },
            { label: 'JetStream', value: jetStreamOn ? 'Enabled' : 'Disabled', tone: jetStreamOn ? STATE_TEXT.ok : undefined },
            { label: 'Version', value: serverInfo?.version || '—' },
            { label: 'Go', value: serverInfo?.go || '—' },
            { label: 'Data out', value: serverInfo ? formatBytes(serverInfo.out_bytes || 0) : '—' },
            { label: 'JetStream memory', value: jetStreamInfo ? formatBytes(jetStreamInfo.memory || 0) : '—' },
            { label: 'JetStream storage', value: jetStreamInfo ? formatBytes(jetStreamInfo.storage || 0) : '—' },
          ]}
        />
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <ChartSection
          title="CPU usage"
          description="NATS server CPU over time"
          data={timeSeriesData}
          colors={colors}
          yUnit="%"
          tooltipFormatter={(value) => [`${value ?? 0}%`, 'CPU']}
          lines={[{ key: 'cpu', color: colors.cpu, name: 'CPU %' }]}
        />
        <ChartSection
          title="Memory usage"
          description="NATS server memory over time"
          data={timeSeriesData}
          colors={colors}
          yTickFormatter={(v) => formatBytes(v)}
          tooltipFormatter={(value) => [formatBytes(Number(value ?? 0)), 'Memory']}
          lines={[{ key: 'memory', color: colors.memory, name: 'Memory' }]}
        />
      </div>
    </div>
  );
}
