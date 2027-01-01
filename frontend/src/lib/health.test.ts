import { describe, it, expect } from 'vitest';

import { summarizeHealth } from './health';

describe('summarizeHealth', () => {
  it('reads status ok as healthy', () => {
    expect(summarizeHealth({ status: 'ok' })).toEqual({ level: 'ok', label: 'Healthy' });
  });

  it('keeps the reason the server gives for being unhealthy', () => {
    expect(summarizeHealth({ status: 'unavailable', status_code: 503, error: "JetStream stream 'A > ORDERS' is not current" }))
      .toEqual({ level: 'crit', label: 'Unhealthy', detail: "JetStream stream 'A > ORDERS' is not current" });
  });

  it('reports an unhealthy status without a reason', () => {
    expect(summarizeHealth({ status: 'unavailable' })).toEqual({ level: 'crit', label: 'Unhealthy', detail: 'Status: unavailable' });
  });

  it('distinguishes an unreachable monitor from an unhealthy server', () => {
    expect(summarizeHealth(null, 'HTTP 502')).toEqual({ level: 'crit', label: 'Unreachable', detail: 'HTTP 502' });
  });

  it('knows nothing before the first answer', () => {
    expect(summarizeHealth(null)).toBeNull();
    expect(summarizeHealth({ unexpected: true })).toBeNull();
  });
});
