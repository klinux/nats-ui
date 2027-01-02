import { describe, it, expect } from 'vitest';

import { buildStreamUpdate, editRetentionOptions, lockedStreamFields, streamFormFromInfo } from './stream-edit';
import type { StreamInfo } from './types';

const ORDERS: StreamInfo = {
  name: 'ORDERS', subjects: ['orders.*', 'order.created'], description: 'all orders', retention: 'limits',
  storage: 'file', messages: 5, bytes: 100, maxMsgs: 10, maxBytes: 20, maxAge: 3600, replicas: 1,
  created: new Date(0), consumers: 0, sealed: false, sources: ['EVENTS'],
};

describe('streamFormFromInfo', () => {
  it('prefills every setting the form shows', () => {
    expect(streamFormFromInfo(ORDERS)).toEqual({
      name: 'ORDERS', subjects: 'orders.*, order.created', description: 'all orders', retention: 'limits',
      storage: 'file', maxMsgs: 10, maxBytes: 20, maxAge: 3600, replicas: 1, mirror: '', sources: 'EVENTS',
    });
  });

  it('prefills the mirror of a mirror stream', () => {
    expect(streamFormFromInfo({ ...ORDERS, subjects: [], sources: undefined, mirror: 'UPSTREAM' }))
      .toMatchObject({ subjects: '', sources: '', mirror: 'UPSTREAM' });
  });
});

// Verified against nats-server 2.15: storage and the mirror can never change,
// and retention cannot move to or from workqueue.
describe('lockedStreamFields', () => {
  it('locks the name, storage and mirror of any stream', () => {
    expect(lockedStreamFields(ORDERS)).toEqual(new Set(['name', 'storage', 'mirror']));
  });

  it('locks retention on a work queue', () => {
    expect(lockedStreamFields({ ...ORDERS, retention: 'workqueue' }).has('retention')).toBe(true);
  });

  it('locks subjects and sources on a mirror, which copies its origin', () => {
    const locked = lockedStreamFields({ ...ORDERS, subjects: [], sources: undefined, mirror: 'UPSTREAM' });
    expect(locked.has('subjects')).toBe(true);
    expect(locked.has('sources')).toBe(true);
  });
});

describe('editRetentionOptions', () => {
  it('does not offer work queue to a stream that is not one', () => {
    expect(editRetentionOptions('interest').map(([v]) => v)).toEqual(['limits', 'interest']);
  });

  it('offers only work queue to a work queue', () => {
    expect(editRetentionOptions('workqueue').map(([v]) => v)).toEqual(['workqueue']);
  });
});

describe('buildStreamUpdate', () => {
  it('sends the edited settings without the name', () => {
    const update = buildStreamUpdate({ ...streamFormFromInfo(ORDERS), maxAge: 60, subjects: 'orders.>' });
    expect(update).toEqual({
      subjects: ['orders.>'], description: 'all orders', retention: 'limits', storage: 'file',
      maxMsgs: 10, maxBytes: 20, maxAge: 60, replicas: 1, sources: [{ name: 'EVENTS' }],
    });
  });
});

describe('unlimited limits round-trip', () => {
  it('sends -1 limits back unchanged', () => {
    const update = buildStreamUpdate(streamFormFromInfo({ ...ORDERS, maxMsgs: -1, maxBytes: -1, maxAge: 0 }));
    expect(update).toMatchObject({ maxMsgs: -1, maxBytes: -1, maxAge: 0 });
  });
});
