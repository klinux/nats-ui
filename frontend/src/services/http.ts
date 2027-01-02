/**
 * fetch with a deadline. A hung backend or proxy used to leave the UI
 * spinning forever; every API call now gives up after a bounded wait.
 *
 * The deadline uses setTimeout rather than AbortSignal.timeout so the same
 * clock drives it in the browser and under test.
 */

/** How long an ordinary API call may take. */
export const DEFAULT_TIMEOUT_MS = 30_000;

/** Object uploads and downloads: the backend allows 5 minutes, plus the trip. */
export const TRANSFER_TIMEOUT_MS = 5 * 60_000 + 30_000;

/** Benchmarks run as long as their message count takes. */
export const BENCH_TIMEOUT_MS = 5 * 60_000;

/** Thrown when the server does not answer in time. */
export class RequestTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`The server did not answer within ${Math.round(timeoutMs / 1000)} seconds. Check that the backend is reachable and try again.`);
    this.name = 'RequestTimeoutError';
  }
}

/**
 * fetch resolves at the headers. Keep the same deadline and caller signal
 * until the reader finishes consuming the body, including on HTTP errors.
 */
export async function timedFetch<T>(
  input: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const caller = init.signal;
  const forward = () => controller.abort(caller?.reason);
  if (caller?.aborted) forward();
  else caller?.addEventListener('abort', forward, { once: true });

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    return await read(response);
  } catch (err) {
    if (timedOut) throw new RequestTimeoutError(timeoutMs);
    if (caller?.aborted) throw caller.reason;
    throw err;
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', forward);
  }
}

/** For API calls that only need the status, or before reading a successful body. */
export async function requireSuccess(response: Response): Promise<void> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error || `HTTP ${response.status}`);
  }
}
