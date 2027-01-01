import { HeartPulse } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import type { HealthSummary } from '../../lib/health';
import { STATE_BG, STATE_SOFT } from '../../lib/state';

interface HealthCardProps {
  health: HealthSummary | null;
  /** null when the monitoring data needed to tell is missing. */
  jetStreamEnabled: boolean | null;
  /** Cumulative slow-consumer events reported by /varz; null when unknown. */
  slowConsumers: number | null;
}

/**
 * Whether the server is fit to serve, and why not when it is not.
 *
 * The reason comes straight from the server's /healthz answer, so "Unhealthy"
 * is never shown without the sentence that explains it.
 */
export function HealthCard({ health, jetStreamEnabled, slowConsumers }: HealthCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">Server Health</CardTitle>
        <HeartPulse className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="space-y-4">
        {health ? (
          <div role="status" className={`rounded-md px-3 py-2 ${STATE_SOFT[health.level]}`}>
            <div className="flex items-center gap-2 font-semibold">
              <span className={`h-2 w-2 shrink-0 rounded-full ${STATE_BG[health.level]}`} aria-hidden />
              {health.label}
            </div>
            {health.detail && <p className="mt-1 break-words text-xs">{health.detail}</p>}
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">Checking…</p>
        )}

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">JetStream</dt>
            <dd className="font-medium">
              {jetStreamEnabled === null ? 'Unknown' : jetStreamEnabled ? 'Enabled' : 'Disabled'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Slow consumers</dt>
            <dd>
              {slowConsumers === null ? (
                <span className="font-medium">—</span>
              ) : (
                <>
                  <span className={slowConsumers > 0 ? 'font-semibold tabular text-state-warn' : 'font-medium tabular'}>
                    {slowConsumers.toLocaleString()}
                  </span>
                  <span className="ml-1 text-xs text-muted-foreground">since server start</span>
                </>
              )}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
