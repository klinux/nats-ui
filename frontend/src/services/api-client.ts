import { openEventStream } from './event-stream';
import { TRANSFER_TIMEOUT_MS, timedFetch } from './http';

const API_BASE = import.meta.env.VITE_API_URL || '';

function getToken(): string | null {
  return localStorage.getItem('nats-ui-token');
}

export function setToken(token: string) {
  localStorage.setItem('nats-ui-token', token);
}

export function clearToken() {
  localStorage.removeItem('nats-ui-token');
}

export function hasToken(): boolean {
  return !!getToken();
}

/** Thrown when the backend rejects the session; the token has been cleared. */
export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

interface RequestOptions extends RequestInit {
  /** Overrides the default deadline, for calls that legitimately take longer. */
  timeoutMs?: number;
}

async function request<T>(path: string, { timeoutMs, ...options }: RequestOptions = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await timedFetch(`${API_BASE}/api${path}`, { ...options, headers }, timeoutMs);

  // Only a request that carried a session can have had it expire. Without one
  // — a login attempt — a 401 is an answer to show, not a reason to reload.
  if (response.status === 401 && token) {
    clearToken();
    window.location.href = '/login';
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error || `HTTP ${response.status}`);
  }

  return response.json();
}

// Auth
export async function login(username: string, password: string): Promise<{ token: string; username: string }> {
  const res = await request<{ token: string; username: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  setToken(res.token);
  return res;
}

export async function getMe(): Promise<{ username: string; role?: string }> {
  return request('/auth/me');
}

export async function getOAuth2Providers(): Promise<{ name: string; clientId: string }[]> {
  return request('/auth/oauth2/providers');
}

export function getOAuth2AuthorizeURL(provider: string): string {
  return `${API_BASE}/api/auth/oauth2/${provider}/authorize`;
}

// Server
export async function fetchServerInfo(): Promise<Record<string, unknown>> {
  return request('/server/info');
}

export async function fetchConnections(subs?: boolean): Promise<Record<string, unknown>> {
  const q = subs ? '?subs=1' : '';
  return request(`/server/connections${q}`);
}

export async function fetchJetStreamInfo(params?: string): Promise<Record<string, unknown>> {
  const q = params ? `?${params}` : '';
  return request(`/server/jetstream${q}`);
}

// Streams
export interface StreamInfo {
  config: Record<string, unknown>;
  state: Record<string, unknown>;
}

export async function listStreams(): Promise<StreamInfo[]> {
  return request('/streams');
}

export async function getStream(name: string): Promise<StreamInfo> {
  return request(`/streams/${name}`);
}

/** An upstream stream for a mirror or a source. */
export interface StreamSourceRef {
  name: string;
}

export interface CreateStreamPayload {
  name: string;
  subjects: string[];
  description?: string;
  retention: 'limits' | 'interest' | 'workqueue';
  storage: 'file' | 'memory';
  maxMsgs: number;
  maxBytes: number;
  maxAge: number;
  replicas: number;
  /** Copy another stream exactly; excludes subjects and sources. */
  mirror?: StreamSourceRef;
  sources?: StreamSourceRef[];
}

export async function createStream(config: CreateStreamPayload): Promise<StreamInfo> {
  return request('/streams', { method: 'POST', body: JSON.stringify(config) });
}

export async function updateStream(name: string, config: {
  subjects: string[];
  description?: string;
  retention: string;
  storage: string;
  maxMsgs: number;
  maxBytes: number;
  maxAge: number;
  replicas: number;
}): Promise<StreamInfo> {
  return request(`/streams/${name}`, { method: 'PUT', body: JSON.stringify(config) });
}

export async function deleteStream(name: string): Promise<void> {
  await request(`/streams/${name}`, { method: 'DELETE' });
}

export async function purgeStream(name: string, subject?: string): Promise<void> {
  const body = subject ? JSON.stringify({ subject }) : undefined;
  await request(`/streams/${name}/purge`, { method: 'POST', body });
}

export interface StreamMessage {
  sequence: number;
  subject: string;
  data: unknown;
  headers: Record<string, string>;
  timestamp: string;
}

export async function getStreamMessages(name: string, last?: number): Promise<StreamMessage[]> {
  const q = last ? `?last=${last}` : '';
  return request(`/streams/${name}/messages${q}`);
}

// Consumers
export interface ConsumerInfo {
  config: Record<string, unknown>;
  stream_name: string;
  name: string;
  delivered: Record<string, unknown>;
  ack_floor: Record<string, unknown>;
  num_pending: number;
  num_waiting: number;
  num_ack_pending: number;
  created: string;
}

/**
 * Lists every consumer across all streams in a single request.
 *
 * Walking streams client-side meant N+1 sequential calls on every poll, which
 * on its own tripped the server's per-IP rate limit.
 */
export async function listAllConsumers(): Promise<ConsumerInfo[]> {
  return request('/consumers');
}

export async function listConsumers(streamName: string): Promise<ConsumerInfo[]> {
  return request(`/streams/${streamName}/consumers`);
}

export async function getConsumer(streamName: string, consumerName: string): Promise<ConsumerInfo> {
  return request(`/streams/${streamName}/consumers/${consumerName}`);
}

export async function createConsumer(streamName: string, config: {
  name: string;
  filterSubject?: string;
  deliverPolicy?: string;
  ackPolicy?: string;
  maxDeliver?: number;
  maxAckPending?: number;
  description?: string;
  durable?: boolean;
}): Promise<ConsumerInfo> {
  return request(`/streams/${streamName}/consumers`, { method: 'POST', body: JSON.stringify(config) });
}

export async function deleteConsumer(streamName: string, consumerName: string): Promise<void> {
  await request(`/streams/${streamName}/consumers/${consumerName}`, { method: 'DELETE' });
}

// KV Store
export interface KVBucket {
  name: string;
  values?: number;
  bytes?: number;
  history?: number;
  ttl?: number;
}

export async function listKVBuckets(): Promise<KVBucket[]> {
  return request('/kv');
}

export async function createKVBucket(name: string, ttl?: number, history?: number): Promise<KVBucket> {
  return request('/kv', { method: 'POST', body: JSON.stringify({ name, ttl, history }) });
}

export async function deleteKVBucket(name: string): Promise<void> {
  await request(`/kv/${name}`, { method: 'DELETE' });
}

export async function listKVKeys(bucket: string): Promise<string[]> {
  return request(`/kv/${bucket}/keys`);
}

export async function getKVValue(bucket: string, key: string): Promise<{ key: string; value: string; revision: number; created: string }> {
  return request(`/kv/${bucket}/keys/${key}`);
}

export async function putKVValue(bucket: string, key: string, value: string): Promise<{ key: string; revision: number }> {
  return request(`/kv/${bucket}/keys/${key}`, { method: 'PUT', body: JSON.stringify({ value }) });
}

export async function deleteKVKey(bucket: string, key: string): Promise<void> {
  await request(`/kv/${bucket}/keys/${key}`, { method: 'DELETE' });
}

// Messages
export async function publishMessage(subject: string, data: unknown, headers?: Record<string, string>): Promise<void> {
  await request('/messages/publish', { method: 'POST', body: JSON.stringify({ subject, data, headers }) });
}

export async function fetchActiveSubjects(): Promise<string[]> {
  return request('/messages/subjects');
}

export interface RequestReplyResponse {
  subject: string;
  data: unknown;
  headers: Record<string, string>;
  timestamp: number;
}

/** Extra wait beyond a request-reply timeout, for the round trip to the backend. */
const REQUEST_REPLY_MARGIN_MS = 5_000;
/** The backend's own default when no timeout is sent (messages_request.go). */
const REQUEST_REPLY_DEFAULT_MS = 5_000;

export async function requestReply(subject: string, data: unknown, headers?: Record<string, string>, timeout?: number): Promise<RequestReplyResponse> {
  return request('/messages/request', {
    method: 'POST',
    body: JSON.stringify({ subject, data, headers, timeout }),
    timeoutMs: (timeout || REQUEST_REPLY_DEFAULT_MS) + REQUEST_REPLY_MARGIN_MS,
  });
}

// Server monitoring
export async function fetchSubscriptions(): Promise<Record<string, unknown>> {
  return request('/server/subscriptions');
}

export async function fetchRoutes(): Promise<Record<string, unknown>> {
  return request('/server/routes');
}

/** Mints a short-lived ticket for the SSE endpoints (see event-stream.ts). */
export async function fetchStreamTicket(): Promise<string> {
  const res = await request<{ ticket: string; expires_in: number }>('/auth/stream-ticket', {
    method: 'POST',
  });
  return res.ticket;
}

/** Subscribes to a subject over SSE, reconnecting automatically. */
export function subscribeSSE(
  subject: string,
  onMessage: (msg: { subject: string; data: unknown; headers?: Record<string, string>; timestamp: number; reply?: string }) => void,
  onError?: (err: unknown) => void
): () => void {
  return openEventStream('/messages/subscribe', { subject }, { onMessage, onError });
}

// Object Store
export interface ObjectStoreBucket {
  name: string;
  description: string;
  sealed: boolean;
  size: number;
  chunks: number;
  ttl?: number;
  storage?: string;
  replicas?: number;
}

export interface ObjectInfo {
  name: string;
  description: string;
  size: number;
  chunks: number;
  digest: string;
  modified: string;
}

export async function listObjectStoreBuckets(): Promise<ObjectStoreBucket[]> {
  return request('/objectstore');
}

export async function getObjectStoreBucket(name: string): Promise<ObjectStoreBucket> {
  return request(`/objectstore/${name}`);
}

export async function createObjectStoreBucket(config: { name: string; description?: string; max_bytes?: number; max_chunk_size?: number; ttl?: number }): Promise<ObjectStoreBucket> {
  return request('/objectstore', { method: 'POST', body: JSON.stringify(config) });
}

export async function deleteObjectStoreBucket(name: string): Promise<void> {
  await request(`/objectstore/${name}`, { method: 'DELETE' });
}

export async function listObjects(bucket: string): Promise<ObjectInfo[]> {
  return request(`/objectstore/${bucket}/objects`);
}

export async function getObjectInfo(bucket: string, name: string): Promise<ObjectInfo> {
  return request(`/objectstore/${bucket}/objects/${name}/info`);
}

export async function uploadObject(bucket: string, name: string, data: Blob | ArrayBuffer): Promise<void> {
  const token = localStorage.getItem('nats-ui-token');
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await timedFetch(`${API_BASE}/api/objectstore/${bucket}/objects/${name}`, {
    method: 'PUT',
    headers,
    body: data,
  }, TRANSFER_TIMEOUT_MS);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error || `HTTP ${response.status}`);
  }
}

export async function downloadObject(bucket: string, name: string): Promise<Blob> {
  const token = localStorage.getItem('nats-ui-token');
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await timedFetch(`${API_BASE}/api/objectstore/${bucket}/objects/${name}`, {
    method: 'GET',
    headers,
  }, TRANSFER_TIMEOUT_MS);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
}

export async function deleteObject(bucket: string, name: string): Promise<void> {
  await request(`/objectstore/${bucket}/objects/${name}`, { method: 'DELETE' });
}

// Consumer pause/resume
export async function pauseConsumer(streamName: string, consumerName: string, pauseUntil?: string): Promise<{ paused: boolean; pause_until?: string }> {
  return request(`/streams/${streamName}/consumers/${consumerName}/pause`, {
    method: 'POST',
    body: JSON.stringify(pauseUntil ? { pause_until: pauseUntil } : {})
  });
}

export async function resumeConsumer(streamName: string, consumerName: string): Promise<{ paused: boolean }> {
  return request(`/streams/${streamName}/consumers/${consumerName}/resume`, { method: 'POST' });
}

// Stream message replay
export async function replayStreamMessages(streamName: string, params: {
  seq?: number;
  last?: number;
  subject?: string;
  start_time?: string;
  limit?: number;
}): Promise<StreamMessage[]> {
  const q = new URLSearchParams();
  if (params.seq) q.set('seq', String(params.seq));
  if (params.last) q.set('last', String(params.last));
  if (params.subject) q.set('subject', params.subject);
  if (params.start_time) q.set('start_time', params.start_time);
  if (params.limit) q.set('limit', String(params.limit));
  return request(`/streams/${streamName}/messages?${q.toString()}`);
}

// Cluster monitoring
export async function fetchGateways(): Promise<Record<string, unknown>> {
  return request('/server/gateways');
}

export async function fetchLeafnodes(): Promise<Record<string, unknown>> {
  return request('/server/leafnodes');
}

export async function fetchAccounts(): Promise<Record<string, unknown>> {
  return request('/server/accounts');
}

export async function fetchAccountDetail(account: string): Promise<Record<string, unknown>> {
  return request(`/server/accounts/${account}`);
}

export async function fetchVarz(): Promise<Record<string, unknown>> {
  return request('/server/varz');
}

// Health
export async function checkHealth(): Promise<{ status: string; connected: boolean }> {
  const response = await timedFetch(`${API_BASE}/api/health`);
  return response.json();
}
