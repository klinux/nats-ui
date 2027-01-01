import { describe, it, expect } from 'vitest';

import { buildStreamPayload, createStreamSchema, type CreateStreamFormData } from './stream-form';

const base: CreateStreamFormData = {
  name: 'ORDERS', subjects: 'orders.*, order.created', description: '', retention: 'interest',
  storage: 'memory', maxMsgs: 10, maxBytes: 20, maxAge: 30, replicas: 1, mirror: '', sources: '',
};

describe('buildStreamPayload', () => {
  it('carries every chosen option through', () => {
    expect(buildStreamPayload(base)).toEqual({
      name: 'ORDERS', subjects: ['orders.*', 'order.created'], description: '', retention: 'interest',
      storage: 'memory', maxMsgs: 10, maxBytes: 20, maxAge: 30, replicas: 1,
    });
  });

  it('drops blank subjects instead of sending an empty one', () => {
    expect(buildStreamPayload({ ...base, subjects: 'a, , b,' }).subjects).toEqual(['a', 'b']);
  });

  it('builds a mirror with no subjects', () => {
    const p = buildStreamPayload({ ...base, subjects: '', mirror: ' ORDERS ' });
    expect(p.mirror).toEqual({ name: 'ORDERS' });
    expect(p.subjects).toEqual([]);
    expect(p.sources).toBeUndefined();
  });

  it('builds a source list', () => {
    expect(buildStreamPayload({ ...base, sources: 'ORDERS, EVENTS, ' }).sources).toEqual([{ name: 'ORDERS' }, { name: 'EVENTS' }]);
  });
});

describe('createStreamSchema', () => {
  const parse = (over: Partial<CreateStreamFormData>) => createStreamSchema.safeParse({ ...base, ...over });

  it('accepts subjects, a mirror, or sources as the origin of messages', () => {
    expect(parse({}).success).toBe(true);
    expect(parse({ subjects: '', mirror: 'ORDERS' }).success).toBe(true);
    expect(parse({ subjects: '', sources: 'ORDERS' }).success).toBe(true);
  });

  it('requires one of them', () => {
    const r = parse({ subjects: ' , ', mirror: '', sources: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['subjects']);
  });

  it('rejects a mirror that also has subjects or sources', () => {
    expect(parse({ mirror: 'ORDERS' }).error?.issues[0]?.path).toEqual(['mirror']);
    expect(parse({ subjects: '', mirror: 'ORDERS', sources: 'EVENTS' }).error?.issues[0]?.path).toEqual(['mirror']);
  });
});
