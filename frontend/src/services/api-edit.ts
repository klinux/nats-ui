/**
 * Edits to existing streams and consumers. Only the settings JetStream lets
 * change are sent; the backend keeps everything else as it is.
 */
import { request, type CreateStreamPayload, type StreamInfo } from './api-client';

/** A stream edit: the create payload without the name, which comes from the path. */
export type StreamUpdatePayload = Omit<CreateStreamPayload, 'name'>;

export async function updateStream(name: string, config: StreamUpdatePayload): Promise<StreamInfo> {
  return request(`/streams/${name}`, { method: 'PUT', body: JSON.stringify(config) });
}

/** The consumer settings JetStream allows to change; a field left out is kept. */
export interface ConsumerUpdatePayload {
  description?: string;
  filterSubject?: string;
  /** -1 for unlimited. */
  maxDeliver?: number;
  /** -1 for unlimited. */
  maxAckPending?: number;
  /** Seconds. */
  ackWait?: number;
}

export async function updateConsumer(
  stream: string, consumer: string, config: ConsumerUpdatePayload,
): Promise<Record<string, unknown>> {
  return request(`/streams/${stream}/consumers/${consumer}`, { method: 'PUT', body: JSON.stringify(config) });
}
