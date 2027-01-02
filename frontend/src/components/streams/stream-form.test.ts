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
    expect(parse({ subjects: '', mirror: 'EVENTS' }).success).toBe(true);
    expect(parse({ subjects: '', sources: 'EVENTS' }).success).toBe(true);
  });

  it('requires one of them', () => {
    const r = parse({ subjects: ' , ', mirror: '', sources: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['subjects']);
  });

  it('rejects a mirror that also has subjects or sources', () => {
    expect(parse({ mirror: 'EVENTS' }).error?.issues[0]?.path).toEqual(['mirror']);
    expect(parse({ subjects: '', mirror: 'EVENTS', sources: 'AUDIT' }).error?.issues[0]?.path).toEqual(['mirror']);
  });

  // The backend refused these with a 400; the form let them through.
  it('refuses what the backend would refuse, on the field at fault', () => {
    expect(parse({ subjects: '', mirror: 'ORDERS' }).error?.issues[0]?.path).toEqual(['mirror']); // mirror of itself
    expect(parse({ sources: 'EVENTS, ORDERS' }).error?.issues[0]?.path).toEqual(['sources']); // sources itself
    expect(parse({ sources: 'EVENTS, EVENTS' }).error?.issues[0]?.message).toMatch(/twice/);
    expect(parse({ subjects: '', mirror: 'ORD ERS' }).error?.issues[0]?.path).toEqual(['mirror']);
    expect(parse({ sources: 'EVENTS, a>b' }).error?.issues[0]?.path).toEqual(['sources']);
  });

  it('refuses dotted upstream names, which JetStream rejects', () => {
    expect(parse({ subjects: '', mirror: 'orders.v2' }).error?.issues[0]?.path).toEqual(['mirror']);
    expect(parse({ sources: 'orders.v2' }).error?.issues[0]?.path).toEqual(['sources']);
    expect(parse({ subjects: '', mirror: 'orders-v2_B' }).success).toBe(true);
  });
});

// JetStream encodes "unlimited" as -1: a stream made with the CLI defaults has
// max msgs and max bytes of -1, and the form refused to save it.
describe('unlimited limits', () => {
  const issue = (over: Partial<CreateStreamFormData>) => {
    const r = createStreamSchema.safeParse({ ...base, ...over });
    return r.success ? null : r.error.issues[0]?.path[0];
  };

  it('accepts -1 for max messages and max bytes', () => {
    expect(issue({ maxMsgs: -1, maxBytes: -1 })).toBeNull();
  });

  it('rejects anything below -1, and a negative max age', () => {
    expect(issue({ maxMsgs: -2 })).toBe('maxMsgs');
    expect(issue({ maxBytes: -10 })).toBe('maxBytes');
    expect(issue({ maxAge: -1 })).toBe('maxAge');
  });
});
