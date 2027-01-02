import { useNatsStore } from '@/stores/nats-store';

/**
 * Whether the session may change things. Unknown counts as yes: pages only
 * render their content once the session, and with it the role, has loaded.
 */
export function useCanWrite(): boolean {
  return useNatsStore((s) => s.role) !== 'viewer';
}
