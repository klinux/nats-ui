import { ChartSection } from './ChartSection';
import type { ChartColors } from './useChartColors';
import type { TimeSeriesDataPoint } from '../../types/monitoring';

interface PerformanceTabProps {
  timeSeriesData: TimeSeriesDataPoint[];
  colors: ChartColors;
}

export function PerformanceTab({ timeSeriesData, colors }: PerformanceTabProps) {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <ChartSection
        title="Message throughput"
        description="Messages processed over time"
        data={timeSeriesData}
        colors={colors}
        lines={[{ key: 'messages', color: colors.messages, name: 'Messages' }]}
      />
      <ChartSection
        title="Data transfer"
        description="Bytes in and out over time"
        data={timeSeriesData}
        colors={colors}
        lines={[
          { key: 'bytesIn', color: colors.bytesIn, name: 'Bytes in' },
          { key: 'bytesOut', color: colors.bytesOut, name: 'Bytes out' },
        ]}
      />
    </div>
  );
}
