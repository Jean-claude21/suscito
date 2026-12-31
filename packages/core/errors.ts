/**
 * An error a person may see. It carries a code the interface translates, never a raw message, and
 * the facts needed to act on it. Never a secret.
 */
export class KeteError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;
  constructor(code: string, status = 400, details?: Record<string, unknown>) {
    super(code);
    this.code = code;
    this.status = status;
    this.details = details;
    this.name = 'KeteError';
  }
}

export interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> };
}

/** Known codes pass through; anything else becomes `internal`, without its message. */
export function toErrorBody(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof KeteError)
    return {
      status: error.status,
      body: { error: { code: error.code, ...(error.details ? { details: error.details } : {}) } },
    };
  return { status: 500, body: { error: { code: 'internal' } } };
}
