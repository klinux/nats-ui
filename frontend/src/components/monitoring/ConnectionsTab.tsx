import { ChartSection } from './ChartSection';
import { Section } from '../page/Section';
import { StatStrip } from '../page/StatStrip';
import type { ChartColors } from './useChartColors';
import type { NatsConnectionInfo, NatsServerInfo, TimeSeriesDataPoint } from '../../types/monitoring';

interface ConnectionsTabProps {
  timeSeriesData: TimeSeriesDataPoint[];
  connections: NatsConnectionInfo | null;
  serverInfo: NatsServerInfo | null;
  colors: ChartColors;
}

export function ConnectionsTab({ timeSeriesData, connections, serverInfo, colors }: ConnectionsTabProps) {
  return (
    <div className="space-y-8">
      <Section title="Connection details">
        {connections?.connections ? (
          <StatStrip
            stats={[
              { label: 'Connections', value: connections.connections.length.toLocaleString() },
              { label: 'Subscriptions', value: (serverInfo?.subscriptions ?? 0).toLocaleString() },
              { label: 'Slow consumers', value: (serverInfo?.slow_consumers ?? 0).toLocaleString() },
              { label: 'Max connections', value: serverInfo?.max_connections?.toLocaleString() ?? 'Unlimited' },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">No connection data available.</p>
        )}
      </Section>
      <ChartSection
        title="Connection activity"
        description="Connection count over time"
        data={timeSeriesData}
        colors={colors}
        lines={[{ key: 'connections', color: colors.connections, name: 'Connections' }]}
      />
    </div>
  );
}
