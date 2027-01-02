import { describe, it, expect, vi, afterEach } from 'vitest';

import { updateConsumer, updateStream } from './api-edit';
import { ApiError, serverFieldError } from './api-error';

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

const EDIT = {
  subjects: ['orders.>'], description: '', retention: 'limits' as const, storage: 'file' as const,
  maxMsgs: 10, maxBytes: 20, maxAge: 30, replicas: 1,
};

describe('edit requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('puts a stream edit at the stream path, without the name in the body', async () => {
    const fetchMock = respond(200, { config: {}, state: {} });
    vi.stubGlobal('fetch', fetchMock);

    await updateStream('ORDERS', EDIT);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/streams\/ORDERS$/);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual(EDIT);
  });

  it('puts a consumer edit at the consumer path', async () => {
    const fetchMock = respond(200, {});
    vi.stubGlobal('fetch', fetchMock);

    await updateConsumer('ORDERS', 'billing', { maxDeliver: 5 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/streams\/ORDERS\/consumers\/billing$/);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ maxDeliver: 5 });
  });

  // The backend names the setting JetStream refused, so the form can put the
  // message next to it instead of in a toast.
  it('keeps the status and the refused field of a failed edit', async () => {
    vi.stubGlobal('fetch', respond(400, { error: 'stream configuration update can not change storage type', field: 'storage' }));

    const err = await updateStream('ORDERS', EDIT).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, field: 'storage', message: expect.stringMatching(/storage type/) });
  });
});

describe('serverFieldError', () => {
  const fields = ['storage', 'subjects'] as const;

  it('returns the field and message when the form has that field', () => {
    expect(serverFieldError(new ApiError('bad', 400, 'storage'), fields)).toEqual({ field: 'storage', message: 'bad' });
  });

  it('returns null for a field the form does not have, or no field', () => {
    expect(serverFieldError(new ApiError('bad', 400, 'mirror'), fields)).toBeNull();
    expect(serverFieldError(new ApiError('bad', 500), fields)).toBeNull();
    expect(serverFieldError(new Error('bad'), fields)).toBeNull();
  });
});
