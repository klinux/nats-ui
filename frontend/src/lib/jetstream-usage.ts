/**
 * JetStream resource usage from the server's /jsz monitoring endpoint.
 *
 * Usage is measured against the server's configured limits (config.max_memory
 * and config.max_storage). The monitoring response is external input, so every
 * field is read defensively: a missing or malformed value becomes 0, never NaN.
 */
import { asRecord, safeCount } from './num';
import type { StateLevel } from './state';

/** Fraction of a limit at which JetStream is getting full. */
export const USAGE_WARN = 0.75;

/** Fraction of a limit at which writes are about to be refused. */
export const USAGE_CRIT = 0.9;

export interface UsageMeter {
  used: number;
  max: number;
  /** used / max, or null when the limit is unknown or unlimited. */
  ratio: number | null;
  level: StateLevel;
}

export interface JetStreamSummary {
  enabled: boolean;
  memory: UsageMeter;
  storage: UsageMeter;
  streams: number;
  consumers: number;
  messages: number;
  apiTotal: number;
  apiErrors: number;
}

export function usageLevel(ratio: number | null): StateLevel {
  if (ratio === null || !Number.isFinite(ratio) || ratio < USAGE_WARN) return 'ok';
  return ratio >= USAGE_CRIT ? 'crit' : 'warn';
}

function meter(used: unknown, max: unknown): UsageMeter {
  const u = safeCount(used);
  const m = safeCount(max);
  const ratio = m > 0 ? u / m : null;
  return { used: u, max: m, ratio, level: usageLevel(ratio) };
}

export function summarizeJetStream(jsz: unknown): JetStreamSummary | null {
  const data = asRecord(jsz);
  if (!data) return null;

  // A server without JetStream omits the config block entirely.
  const config = asRecord(data.config);
  const api = asRecord(data.api);

  return {
    enabled: config !== null,
    memory: meter(data.memory, config?.max_memory),
    storage: meter(data.storage, config?.max_storage),
    streams: safeCount(data.streams),
    consumers: safeCount(data.consumers),
    messages: safeCount(data.messages),
    apiTotal: safeCount(api?.total),
    apiErrors: safeCount(api?.errors),
  };
}
