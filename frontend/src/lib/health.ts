/**
 * Server health from the /healthz monitoring endpoint.
 *
 * Three different situations must not blur into one "error": the server says
 * it is healthy, the server says it is not (and why), and the monitor cannot be
 * reached at all.
 */
import { asRecord } from './num';
import type { StateLevel } from './state';

export interface HealthSummary {
  level: StateLevel;
  label: string;
  detail?: string;
}

/**
 * @param healthz   the /healthz body, or null when there is none
 * @param fetchError why the request itself failed, if it did
 * @returns null until there is something to report
 */
export function summarizeHealth(healthz: unknown, fetchError?: string | null): HealthSummary | null {
  if (fetchError) {
    return { level: 'crit', label: 'Unreachable', detail: fetchError };
  }

  const data = asRecord(healthz);
  const status = typeof data?.status === 'string' ? data.status : null;
  if (status === null) return null;

  if (status === 'ok') return { level: 'ok', label: 'Healthy' };

  const reason = typeof data?.error === 'string' && data.error ? data.error : `Status: ${status}`;
  return { level: 'crit', label: 'Unhealthy', detail: reason };
}
