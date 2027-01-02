/**
 * Edit-consumer form: the settings JetStream lets an existing consumer
 * change. Checked against nats-server: description, filter subject, max
 * deliver, max ack pending and ack wait can change; ack policy, deliver
 * policy and the rest are fixed when the consumer is created.
 */
import { z } from 'zod';

import type { ConsumerInfo } from '../../services/api-client';
import type { ConsumerUpdatePayload } from '../../services/api-edit';

const NS_PER_SECOND = 1_000_000_000;
const DEFAULT_ACK_WAIT_SECONDS = 30;

/** -1 (unlimited) or a positive whole number. */
const limit = (what: string) => z.number().int(`${what} must be a whole number`)
  .refine((n) => n === -1 || n >= 1, `${what} must be -1 (unlimited) or at least 1`);

export const consumerEditSchema = z.object({
  description: z.string(),
  filterSubject: z.string().refine((s) => !/\s/.test(s.trim()), 'A subject cannot contain spaces'),
  maxDeliver: limit('Max deliver'),
  maxAckPending: limit('Max ack pending'),
  ackWait: z.number().int('Ack wait must be whole seconds').min(1, 'Ack wait must be at least 1 second'),
});

export type ConsumerEditForm = z.infer<typeof consumerEditSchema>;
export type ConsumerEditField = keyof ConsumerEditForm;

export const CONSUMER_EDIT_FIELDS: readonly ConsumerEditField[] = [
  'description', 'filterSubject', 'maxDeliver', 'maxAckPending', 'ackWait',
];

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function consumerFormFromInfo(info: ConsumerInfo): { values: ConsumerEditForm; lockedFilters: string[] | null } {
  const config = info.config ?? {};
  const filters = Array.isArray(config.filter_subjects) ? (config.filter_subjects as unknown[]).map(String) : [];
  // A list is display-only. Keep it out of the single-subject validator and update payload.
  const lockedFilters = filters.length > 1 ? filters : null;
  const filter = typeof config.filter_subject === 'string' && config.filter_subject ? config.filter_subject : filters[0];
  const ackWaitNs = num(config.ack_wait);
  return {
    values: {
      description: typeof config.description === 'string' ? config.description : '',
      filterSubject: lockedFilters ? '' : (filter ?? ''),
      maxDeliver: num(config.max_deliver) > 0 ? num(config.max_deliver) : -1,
      maxAckPending: num(config.max_ack_pending) > 0 ? num(config.max_ack_pending) : -1,
      ackWait: ackWaitNs > 0 ? Math.max(1, Math.round(ackWaitNs / NS_PER_SECOND)) : DEFAULT_ACK_WAIT_SECONDS,
    },
    lockedFilters,
  };
}

/** The fields that differ from what the form opened with; the backend keeps the rest. */
export function buildConsumerUpdate(data: ConsumerEditForm, before: ConsumerEditForm): ConsumerUpdatePayload {
  const update: ConsumerUpdatePayload = {};
  const filter = data.filterSubject.trim();
  if (data.description !== before.description) update.description = data.description;
  if (filter !== before.filterSubject) update.filterSubject = filter;
  if (data.maxDeliver !== before.maxDeliver) update.maxDeliver = data.maxDeliver;
  if (data.maxAckPending !== before.maxAckPending) update.maxAckPending = data.maxAckPending;
  if (data.ackWait !== before.ackWait) update.ackWait = data.ackWait;
  return update;
}
