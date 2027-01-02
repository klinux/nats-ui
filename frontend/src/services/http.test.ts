import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BENCH_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, RequestTimeoutError, TRANSFER_TIMEOUT_MS, timedFetch } from './http';
import { listStreams, requestReply, uploadObject } from './api-client';
import { runBenchmark } from './api-client-extended';

/** A fetch that never answers, but rejects like the real one when aborted. */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError')));
  }));
}

/** Resolves to 'pending' if p has not settled yet. */
async function state(p: Promise<unknown>) {
  return Promise.race([p.then(() => 'resolved', () => 'rejected'), Promise.resolve('pending')]);
}

describe('timedFetch', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('gives up after the default timeout with a clear message', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = timedFetch('/api/x');
    p.catch(() => {});

    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS - 1);
    expect(await state(p)).toBe('pending');

    await vi.advanceTimersByTimeAsync(1);
    await expect(p).rejects.toBeInstanceOf(RequestTimeoutError);
    await expect(p).rejects.toThrow('The server did not answer within 30 seconds');
  });

  it('lets the caller pick a longer timeout', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = timedFetch('/api/x', {}, 60_000);
    p.catch(() => {});

    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    expect(await state(p)).toBe('pending');
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(p).rejects.toThrow('within 60 seconds');
  });

  it('keeps a cancellation by the caller a cancellation, not a timeout', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const caller = new AbortController();
    const p = timedFetch('/api/x', { signal: caller.signal });
    p.catch(() => {});

    caller.abort();
    await expect(p).rejects.not.toBeInstanceOf(RequestTimeoutError);
    await expect(p).rejects.toHaveProperty('name', 'AbortError');
  });

  it('clears its timer once the response arrives', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
    await timedFetch('/api/x');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('API calls use it', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('times out an ordinary call after 30 seconds', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = listStreams();
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    await expect(p).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it('waits a request-reply out for its own timeout plus a margin', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = requestReply('svc', 'x', undefined, 28_000);
    p.catch(() => {});

    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    expect(await state(p)).toBe('pending');
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(p).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it.each([
    ['a benchmark', () => runBenchmark({ subject: 'bench' }), BENCH_TIMEOUT_MS],
    ['an object upload', () => uploadObject('b', 'o', new Blob(['x'])), TRANSFER_TIMEOUT_MS],
  ])('gives %s its longer deadline', async (_name, call, deadline) => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = call();
    p.catch(() => {});

    await vi.advanceTimersByTimeAsync(deadline - 1);
    expect(await state(p)).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).rejects.toBeInstanceOf(RequestTimeoutError);
  });
});
