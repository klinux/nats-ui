import { describe, it, expect } from 'vitest';

import { buildConsumerUpdate, consumerEditSchema, consumerFormFromInfo } from './consumer-edit';
import type { ConsumerInfo } from '../../services/api-client';

function info(config: Record<string, unknown>): ConsumerInfo {
  return { config, stream_name: 'ORDERS', name: 'billing' } as ConsumerInfo;
}

const BILLING = info({
  description: 'bills', filter_subject: 'orders.paid', max_deliver: 5,
  max_ack_pending: 1000, ack_wait: 30_000_000_000, ack_policy: 'explicit',
});

describe('consumerFormFromInfo', () => {
  it('prefills the editable settings, ack wait in seconds', () => {
    expect(consumerFormFromInfo(BILLING)).toEqual({
      values: { description: 'bills', filterSubject: 'orders.paid', maxDeliver: 5, maxAckPending: 1000, ackWait: 30 },
      lockedFilters: null,
    });
  });

  it('shows unset limits as unlimited', () => {
    expect(consumerFormFromInfo(info({ max_deliver: 0, max_ack_pending: 0 })).values)
      .toMatchObject({ maxDeliver: -1, maxAckPending: -1, ackWait: 30, filterSubject: '', description: '' });
  });

  // The form edits a single filter; saving one would drop the others.
  it('locks the filter of a consumer with several', () => {
    const form = consumerFormFromInfo(info({ filter_subjects: ['orders.paid', 'orders.refunded'] }));
    expect(form.lockedFilters).toEqual(['orders.paid', 'orders.refunded']);
    expect(form.values.filterSubject).toBe('');
    expect(consumerEditSchema.safeParse(form.values).success).toBe(true);
  });
});

describe('buildConsumerUpdate', () => {
  const before = consumerFormFromInfo(BILLING).values;

  it('sends only what changed', () => {
    expect(buildConsumerUpdate({ ...before, maxDeliver: 10, filterSubject: ' orders.> ' }, before))
      .toEqual({ maxDeliver: 10, filterSubject: 'orders.>' });
  });

  it('sends nothing when nothing changed', () => {
    expect(buildConsumerUpdate(before, before)).toEqual({});
  });
});

describe('consumerEditSchema', () => {
  const ok = consumerFormFromInfo(BILLING).values;
  const issue = (over: Partial<typeof ok>) => {
    const r = consumerEditSchema.safeParse({ ...ok, ...over });
    return r.success ? null : r.error.issues[0]?.path[0];
  };

  it('accepts the prefilled values and unlimited limits', () => {
    expect(issue({})).toBeNull();
    expect(issue({ maxDeliver: -1, maxAckPending: -1 })).toBeNull();
  });

  it('rejects what JetStream would', () => {
    expect(issue({ maxDeliver: 0 })).toBe('maxDeliver');
    expect(issue({ maxAckPending: -5 })).toBe('maxAckPending');
    expect(issue({ ackWait: 0 })).toBe('ackWait');
    expect(issue({ filterSubject: 'orders paid' })).toBe('filterSubject');
  });
});
