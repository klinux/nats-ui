/**
 * Three-level state shared by everything that signals health: consumer lag,
 * JetStream usage, server health.
 *
 * These maps hold complete class names on purpose. Tailwind scans source text
 * for literal classes, so an interpolated `bg-state-${level}` is never
 * generated.
 */
export type StateLevel = 'ok' | 'warn' | 'crit';

export const STATE_BG: Record<StateLevel, string> = {
  ok: 'bg-state-ok',
  warn: 'bg-state-warn',
  crit: 'bg-state-crit',
};

export const STATE_TEXT: Record<StateLevel, string> = {
  ok: 'text-state-ok',
  warn: 'text-state-warn',
  crit: 'text-state-crit',
};

/** Soft background with readable foreground, for badges and banners. */
export const STATE_SOFT: Record<StateLevel, string> = {
  ok: 'bg-state-ok-soft text-state-ok-on-soft',
  warn: 'bg-state-warn-soft text-state-warn-on-soft',
  crit: 'bg-state-crit-soft text-state-crit-on-soft',
};
