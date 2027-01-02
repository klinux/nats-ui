import type { ReactNode } from 'react';

import { useCanWrite } from '@/hooks/useCanWrite';

/**
 * Renders its children only for sessions that may write. The backend refuses
 * viewers' writes regardless; this just keeps buttons they cannot use out of
 * their way.
 */
export function WriteOnly({ children }: { children: ReactNode }) {
  return useCanWrite() ? <>{children}</> : null;
}
