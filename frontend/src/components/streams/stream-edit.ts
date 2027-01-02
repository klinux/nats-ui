/**
 * Edit-stream form: the create form's fields, prefilled from a live stream,
 * with the settings JetStream will not change locked.
 *
 * What is locked was checked against nats-server: an update that changes the
 * storage type or the mirror is refused, and so is one that moves retention
 * to or from workqueue (limits and interest can trade places). A mirror
 * copies its origin, so its subjects and sources are not its own to edit.
 */
import type { StreamUpdatePayload } from '../../services/api-edit';
import { buildStreamPayload, type CreateStreamFormData } from './stream-form';
import type { StreamInfo } from './types';

export type StreamFormField = keyof CreateStreamFormData;

/** Every form field the backend may name when it refuses an edit. */
export const STREAM_FORM_FIELDS: readonly StreamFormField[] = [
  'name', 'subjects', 'description', 'retention', 'storage', 'maxMsgs',
  'maxBytes', 'maxAge', 'replicas', 'mirror', 'sources',
];

export function streamFormFromInfo(stream: StreamInfo): CreateStreamFormData {
  return {
    name: stream.name,
    subjects: stream.subjects.join(', '),
    description: stream.description ?? '',
    retention: stream.retention,
    storage: stream.storage,
    maxMsgs: stream.maxMsgs,
    maxBytes: stream.maxBytes,
    maxAge: stream.maxAge,
    replicas: stream.replicas,
    mirror: stream.mirror ?? '',
    sources: (stream.sources ?? []).join(', '),
  };
}

export function lockedStreamFields(stream: StreamInfo): Set<StreamFormField> {
  const locked = new Set<StreamFormField>(['name', 'storage', 'mirror']);
  if (stream.retention === 'workqueue') locked.add('retention');
  if (stream.mirror) {
    locked.add('subjects');
    locked.add('sources');
  }
  return locked;
}

type Retention = CreateStreamFormData['retention'];

export const RETENTION_OPTIONS: [Retention, string][] = [
  ['limits', 'Limits'], ['interest', 'Interest'], ['workqueue', 'Work Queue'],
];

/** The retention policies a stream that has `current` can move to. */
export function editRetentionOptions(current: Retention): [Retention, string][] {
  return current === 'workqueue'
    ? RETENTION_OPTIONS.filter(([v]) => v === 'workqueue')
    : RETENTION_OPTIONS.filter(([v]) => v !== 'workqueue');
}

export function buildStreamUpdate(data: CreateStreamFormData): StreamUpdatePayload {
  // The name comes from the path; the body carries only what may change.
  const update: Partial<ReturnType<typeof buildStreamPayload>> = buildStreamPayload(data);
  delete update.name;
  return update as StreamUpdatePayload;
}
