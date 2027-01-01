export interface ChartColors {
  grid: string;
  text: string;
  messages: string;
  bytesIn: string;
  bytesOut: string;
  connections: string;
  cpu: string;
  memory: string;
  bar: string;
  tooltip: { bg: string; border: string };
}

/**
 * Chart colours from the theme tokens in globals.css. SVG strokes and the
 * tooltip's inline style both resolve CSS variables, so the charts follow the
 * light and dark themes without reading the theme here.
 */
const COLORS: ChartColors = {
  grid: 'var(--border)',
  text: 'var(--muted-foreground)',
  messages: 'var(--chart-1)',
  bytesIn: 'var(--chart-3)',
  bytesOut: 'var(--chart-1)',
  connections: 'var(--chart-5)',
  cpu: 'var(--chart-2)',
  memory: 'var(--chart-3)',
  bar: 'var(--chart-1)',
  tooltip: { bg: 'var(--popover)', border: 'var(--border)' },
};

export function useChartColors(): ChartColors {
  return COLORS;
}
