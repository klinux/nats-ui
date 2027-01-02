/**
 * A request the backend answered with an error. `field` is set when the
 * backend could tell which form field caused it, e.g. a setting JetStream
 * refuses to change on an existing stream.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly field?: string;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
  }
}

/** The field of `fields` the error points at, with its message, or null. */
export function serverFieldError<F extends string>(
  err: unknown, fields: readonly F[],
): { field: F; message: string } | null {
  if (!(err instanceof ApiError) || !err.field) return null;
  const field = fields.find((f) => f === err.field);
  return field ? { field, message: err.message } : null;
}
