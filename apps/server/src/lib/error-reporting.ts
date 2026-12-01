import type { Logger } from "pino";
import { isDomainError, type ErrorKind } from "~/services/errors";

/** Safe message for any failure that isn't a domain error. */
export const INTERNAL_ERROR_MESSAGE = "Internal server error";

/** Expected failures: auth, rate limits and upstream at `warn`, the rest at `debug`. */
const LOG_LEVEL_BY_KIND: Record<ErrorKind, "debug" | "warn"> = {
  not_found: "debug",
  invalid: "debug",
  conflict: "debug",
  forbidden: "warn",
  unauthorized: "warn",
  rate_limited: "warn",
  upstream: "warn",
};

/**
 * Logs a failure once, at the boundary that turns it into a response. Domain
 * errors are expected and log at their kind's level; anything else is
 * unexpected and logs at `error` with the error itself.
 */
export function logBoundaryError(
  logger: Logger,
  error: unknown,
  fields: Record<string, unknown> = {},
): void {
  if (isDomainError(error)) {
    logger[LOG_LEVEL_BY_KIND[error.kind]](
      { ...fields, kind: error.kind, code: error.code },
      error.message,
    );
    return;
  }
  logger.error({ ...fields, err: error }, "unhandled error");
}
