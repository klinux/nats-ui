import { Panel } from '../page/Panel';
import { sparklinePath } from '../../lib/series';

interface ThroughputHeroProps {
  /** Messages per second, derived from consecutive polls. */
  rate: number;
  /** Recent rate samples, oldest first. */
  history: number[];
  /** Cumulative messages processed. */
  total: number;
}

// The path is computed in this box and stretched to the panel width.
const WIDTH = 600;
const HEIGHT = 72;

function formatRate(rate: number): string {
  if (rate >= 1_000_000) return `${(rate / 1_000_000).toFixed(1)}M`;
  if (rate >= 1_000) return `${(rate / 1_000).toFixed(1)}k`;
  return rate.toFixed(rate < 10 ? 1 : 0);
}

/**
 * The dashboard's lead number.
 *
 * Four identical metric cards implied that uptime matters as much as
 * throughput. Throughput is what people open this page for, so it gets the
 * size, the trend line and the only animation on the page.
 */
export function ThroughputHero({ rate, history, total }: ThroughputHeroProps) {
  const path = sparklinePath(history, WIDTH, HEIGHT);

  return (
    <Panel className="flex flex-col gap-5 p-5 md:flex-row md:items-end md:gap-10">
      <div className="flex shrink-0 flex-col gap-1">
        <span className="text-sm font-medium text-muted-foreground">Throughput</span>
        <div className="flex items-baseline gap-2">
          <span className="tabular text-4xl font-semibold leading-none tracking-tight">
            {formatRate(rate)}
          </span>
          <span className="text-sm text-muted-foreground">msgs/s</span>
        </div>
        <span className="tabular text-xs text-muted-foreground">
          {total.toLocaleString()} processed since start
        </span>
      </div>

      {path ? (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          fill="none"
          className="h-[72px] w-full min-w-0 flex-1"
          role="img"
          aria-label={`Throughput over the last ${history.length} samples`}
        >
          <defs>
            <linearGradient id="throughput-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--primary)" stopOpacity="0.18" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${path} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`} fill="url(#throughput-fill)" />
          <path d={path} stroke="var(--primary)" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <span className="flex h-[72px] flex-1 items-center justify-center rounded-md bg-muted/40 text-xs text-muted-foreground">Collecting samples…</span>
      )}
    </Panel>
  );
}
