import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { login, listStreams, setToken, hasToken, UnauthorizedError } from './api-client';

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

describe('request error handling', () => {
  const originalLocation = window.location;
  let href = '';

  beforeEach(() => {
    localStorage.clear();
    href = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, set href(v: string) { href = v; }, get href() { return href; } },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    vi.unstubAllGlobals();
  });

  // A wrong password is a 401 too. Treating it as an expired session reloaded
  // the login page, so the user never saw "invalid credentials".
  it('reports a failed login instead of redirecting', async () => {
    vi.stubGlobal('fetch', respond(401, { error: 'invalid credentials' }));

    await expect(login('admin', 'nope')).rejects.toThrow('invalid credentials');
    expect(href).toBe('');
  });

  it('surfaces the lockout message', async () => {
    vi.stubGlobal('fetch', respond(429, { error: 'too many failed login attempts; try again in 15 minute(s)' }));

    await expect(login('admin', 'nope')).rejects.toThrow(/try again in 15 minute/);
  });

  it('still sends an expired session back to the login page', async () => {
    setToken('expired');
    vi.stubGlobal('fetch', respond(401, { error: 'invalid or expired token' }));

    await expect(listStreams()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(href).toBe('/login');
    expect(hasToken()).toBe(false);
  });
});
