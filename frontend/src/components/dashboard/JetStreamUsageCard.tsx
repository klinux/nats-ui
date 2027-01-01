import { HardDrive } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { formatBytes } from '../../lib/format';
import type { JetStreamSummary, UsageMeter } from '../../lib/jetstream-usage';
import { STATE_BG, STATE_TEXT } from '../../lib/state';

interface JetStreamUsageCardProps {
  summary: JetStreamSummary | null;
  /** The last poll got no /jsz answer: say so rather than spin forever. */
  unavailable?: boolean;
}

/**
 * How full JetStream is, against the limits the server was started with.
 *
 * A full store refuses writes, so usage is drawn as a meter coloured by how
 * close it is to the limit rather than as two byte counts to compare by eye.
 */
export function JetStreamUsageCard({ summary, unavailable = false }: JetStreamUsageCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">JetStream Usage</CardTitle>
        <HardDrive className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        {!summary ? (
          <p className="text-sm text-muted-foreground">
            {unavailable ? 'Usage unavailable: the monitoring endpoint did not answer.' : 'Loading…'}
          </p>
        ) : !summary.enabled ? (
          <p className="text-sm text-muted-foreground">JetStream is not enabled on this server.</p>
        ) : (
          <div className="space-y-4">
            <UsageRow label="Memory" meter={summary.memory} />
            <UsageRow label="Storage" meter={summary.storage} />
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <Stat label="Streams" value={summary.streams.toLocaleString()} />
              <Stat label="Consumers" value={summary.consumers.toLocaleString()} />
              <Stat label="Messages" value={summary.messages.toLocaleString()} />
              <Stat
                label="API errors"
                value={`${summary.apiErrors.toLocaleString()} / ${summary.apiTotal.toLocaleString()}`}
                warn={summary.apiErrors > 0}
              />
            </dl>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function UsageRow({ label, meter }: { label: string; meter: UsageMeter }) {
  if (meter.ratio === null) {
    return (
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{formatBytes(meter.used)} used · no limit</span>
      </div>
    );
  }

  const percent = Math.round(meter.ratio * 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className={meter.level === 'ok' ? 'tabular text-muted-foreground' : `tabular font-semibold ${STATE_TEXT[meter.level]}`}>
          {formatBytes(meter.used)} / {formatBytes(meter.max)} · {percent}%
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label}: ${percent}% of ${formatBytes(meter.max)} used`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${STATE_BG[meter.level]}`}
          style={{ width: `${Math.min(100, percent)}%` }}
        />
      </div>
    </div>
  );
}

function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={warn ? 'font-semibold tabular text-state-warn' : 'font-medium tabular'}>{value}</dd>
    </div>
  );
}
