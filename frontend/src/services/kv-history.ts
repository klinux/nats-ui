import { request } from './api-client';

/** One revision of a KV key, as the backend returns it, newest first. */
export interface KVRevision {
  value: string;
  revision: number;
  operation: 'PUT' | 'DEL' | 'PURGE';
  created: string;
}

export async function fetchKVHistory(bucket: string, key: string): Promise<KVRevision[]> {
  const data = await request<unknown>(
    `/kv/${encodeURIComponent(bucket)}/keys/${encodeURIComponent(key)}/history`,
  );
  return Array.isArray(data) ? (data as KVRevision[]) : [];
}
