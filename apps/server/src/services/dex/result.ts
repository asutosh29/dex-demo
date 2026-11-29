/** An error an operation reports to the caller, e.g. a permission denial. */
export type OperationError = { error: string; [detail: string]: unknown };

/**
 * Outcome of a Dex operation. Adapters turn `data` into a tool result and
 * `error` into a tool error (MCP) or an error payload (agent). Unexpected
 * failures are thrown, not returned.
 */
export type OperationResult<T> =
  { ok: true; data: T } | { ok: false; error: OperationError };

export const ok = <T>(data: T): OperationResult<T> => ({ ok: true, data });

export const fail = (
  error: string,
  details: Record<string, unknown> = {},
): OperationResult<never> => ({ ok: false, error: { error, ...details } });

/** The tool payload for a result: its data, or the error object. */
export const payloadOf = <R extends OperationResult<unknown>>(result: R) =>
  (result.ok ? result.data : result.error) as
    Extract<R, { ok: true }>["data"] | OperationError;
