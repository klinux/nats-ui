/**
 * Create-stream form: validation and the payload it becomes.
 *
 * Kept out of the dialog so the rules a stream must satisfy are testable on
 * their own. They mirror the backend's: messages come from subjects, from one
 * mirrored stream, or from source streams; a mirror copies its origin exactly
 * and so has neither subjects nor sources.
 */
import { z } from 'zod';

import type { CreateStreamPayload } from '../../services/api-client';

/** Splits a comma-separated field, dropping blanks. */
export function splitList(value: string | undefined): string[] {
  return (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** What JetStream accepts as a stream name: no dots, spaces or wildcards. */
const STREAM_NAME = /^[a-zA-Z0-9_-]+$/;

/** Why an upstream name is unusable for this stream, or null. */
function upstreamProblem(stream: string, upstream: string): string | null {
  if (!STREAM_NAME.test(upstream)) return `"${upstream}" is not a valid stream name`;
  if (upstream === stream) return 'A stream cannot mirror or source itself';
  return null;
}

/**
 * A limit in JetStream's encoding, where -1 means unlimited. Streams made
 * with the NATS CLI's defaults carry -1, so the form must take it back.
 */
const unlimitedOrMore = (what: string) => z.number(`${what} must be a number`)
  .int(`${what} must be a whole number`)
  .min(-1, `${what} must be -1 (unlimited) or more`);

export const createStreamSchema = z
  .object({
    name: z.string().min(1, 'Stream name is required').regex(STREAM_NAME, 'Use only letters, digits, - and _'),
    subjects: z.string(),
    description: z.string().optional(),
    retention: z.enum(['limits', 'interest', 'workqueue']),
    storage: z.enum(['file', 'memory']),
    maxMsgs: unlimitedOrMore('Max messages'),
    maxBytes: unlimitedOrMore('Max bytes'),
    maxAge: z.number().int('Max age must be whole seconds').min(0, 'Max age must be 0 (forever) or more seconds'),
    replicas: z.number().min(1).max(5),
    mirror: z.string().optional(),
    sources: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const subjects = splitList(data.subjects);
    const sources = splitList(data.sources);
    const mirror = data.mirror?.trim();

    if (mirror) {
      if (subjects.length > 0) {
        ctx.addIssue({ code: 'custom', path: ['mirror'], message: 'A mirror cannot have subjects: clear them on the Basic tab' });
      } else if (sources.length > 0) {
        ctx.addIssue({ code: 'custom', path: ['mirror'], message: 'A mirror cannot also have sources' });
      } else {
        const problem = upstreamProblem(data.name, mirror);
        if (problem) ctx.addIssue({ code: 'custom', path: ['mirror'], message: problem });
      }
      return;
    }

    const seen = new Set<string>();
    for (const source of sources) {
      const problem = seen.has(source) ? `Source "${source}" is listed twice` : upstreamProblem(data.name, source);
      if (problem) {
        ctx.addIssue({ code: 'custom', path: ['sources'], message: problem });
        return;
      }
      seen.add(source);
    }
    if (subjects.length === 0 && sources.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['subjects'], message: 'Give at least one subject, or a mirror or source' });
    }
  });

export type CreateStreamFormData = z.infer<typeof createStreamSchema>;

export const defaultStreamForm: CreateStreamFormData = {
  name: '', subjects: '', description: '', retention: 'limits',
  storage: 'file', maxMsgs: 1000000, maxBytes: 1073741824,
  maxAge: 0, replicas: 1, mirror: '', sources: '',
};

export function buildStreamPayload(data: CreateStreamFormData): CreateStreamPayload {
  const payload: CreateStreamPayload = {
    name: data.name,
    subjects: splitList(data.subjects),
    description: data.description,
    retention: data.retention,
    storage: data.storage,
    maxMsgs: data.maxMsgs,
    maxBytes: data.maxBytes,
    maxAge: data.maxAge,
    replicas: data.replicas,
  };

  const mirror = data.mirror?.trim();
  if (mirror) {
    payload.mirror = { name: mirror };
    return payload;
  }
  const sources = splitList(data.sources);
  if (sources.length > 0) {
    payload.sources = sources.map((name) => ({ name }));
  }
  return payload;
}
