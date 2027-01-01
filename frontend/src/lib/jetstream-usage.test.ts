import { describe, it, expect } from 'vitest';

import { summarizeJetStream, usageLevel, USAGE_CRIT, USAGE_WARN } from './jetstream-usage';

// Shape taken from a real NATS 2.15 /jsz response.
const jsz = {
  memory: 1024,
  storage: 75 * 1024,
  streams: 4,
  consumers: 9,
  messages: 120_000,
  bytes: 76_800,
  api: { total: 500, errors: 3 },
  config: { max_memory: 4096, max_storage: 100 * 1024 },
};

describe('usageLevel', () => {
  it('escalates at its thresholds', () => {
    expect(usageLevel(0)).toBe('ok');
    expect(usageLevel(USAGE_WARN - 0.001)).toBe('ok');
    expect(usageLevel(USAGE_WARN)).toBe('warn');
    expect(usageLevel(USAGE_CRIT)).toBe('crit');
    expect(usageLevel(1.2)).toBe('crit');
  });

  it('treats an unknown ratio as healthy, not as an emergency', () => {
    expect(usageLevel(null)).toBe('ok');
    expect(usageLevel(Number.NaN)).toBe('ok');
  });
});

describe('summarizeJetStream', () => {
  it('reports usage against the configured limits', () => {
    const s = summarizeJetStream(jsz);
    expect(s?.enabled).toBe(true);
    expect(s?.memory).toEqual({ used: 1024, max: 4096, ratio: 0.25, level: 'ok' });
    expect(s?.storage).toMatchObject({ used: 75 * 1024, max: 100 * 1024, ratio: 0.75, level: 'warn' });
    expect(s).toMatchObject({ streams: 4, consumers: 9, messages: 120_000, apiTotal: 500, apiErrors: 3 });
  });

  it('reads a server without JetStream as disabled', () => {
    // Without JetStream the server omits the config block entirely.
    expect(summarizeJetStream({ memory: 0, storage: 0, api: { total: 0, errors: 0 } })?.enabled).toBe(false);
  });

  it('has no ratio when the limit is unknown', () => {
    const s = summarizeJetStream({ ...jsz, config: { max_memory: 0, max_storage: -1 } });
    expect(s?.memory.ratio).toBeNull();
    expect(s?.storage.ratio).toBeNull();
    expect(s?.memory.level).toBe('ok');
  });

  it('defends against malformed values instead of rendering NaN', () => {
    const s = summarizeJetStream({ memory: 'lots', config: { max_memory: '1' }, api: null, streams: -2 });
    expect(s?.memory).toEqual({ used: 0, max: 0, ratio: null, level: 'ok' });
    expect(s?.streams).toBe(0);
    expect(s?.apiErrors).toBe(0);
  });

  it('returns null when there is nothing to summarise', () => {
    expect(summarizeJetStream(null)).toBeNull();
    expect(summarizeJetStream('nope')).toBeNull();
  });
});
