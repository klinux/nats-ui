import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

import { Panel } from '../page/Panel';
import { Section } from '../page/Section';
import type { ChartColors } from './useChartColors';
import type { TimeSeriesDataPoint } from '../../types/monitoring';

export interface ChartLine {
  key: keyof TimeSeriesDataPoint;
  color: string;
  name?: string;
}

interface ChartSectionProps {
  title: string;
  description?: string;
  data: TimeSeriesDataPoint[];
  lines: ChartLine[];
  colors: ChartColors;
  yUnit?: string;
  yTickFormatter?: (value: number) => string;
  tooltipFormatter?: (value: unknown) => [string, string];
}

/** Matches the placeholder's h-[220px], so the panel keeps its size once data arrives. */
const HEIGHT = 220;

/** A titled time-series line chart, or a placeholder until two samples exist. */
export function ChartSection({
  title, description, data, lines, colors, yUnit, yTickFormatter, tooltipFormatter,
}: ChartSectionProps) {
  const tick = { fill: colors.text, fontSize: 12 };
  return (
    <Section title={title} description={description}>
      <Panel className="p-4">
        {data.length >= 2 ? (
          <ResponsiveContainer width="100%" height={HEIGHT}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
              <XAxis dataKey="time" tick={tick} tickLine={false} axisLine={{ stroke: colors.grid }} />
              <YAxis unit={yUnit} tickFormatter={yTickFormatter} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip
                formatter={tooltipFormatter}
                contentStyle={{ backgroundColor: colors.tooltip.bg, borderColor: colors.tooltip.border, borderRadius: 8, fontSize: 12 }}
              />
              {lines.map((l) => (
                <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            Collecting data…
          </div>
        )}
      </Panel>
    </Section>
  );
}
