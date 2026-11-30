import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Logger } from "pino";
import {
  INTERNAL_ERROR_MESSAGE,
  logBoundaryError,
} from "~/lib/error-reporting";
import { isDomainError, type ErrorKind } from "~/services/errors";

const HTTP_STATUS_BY_KIND: Record<ErrorKind, ContentfulStatusCode> = {
  not_found: 404,
  forbidden: 403,
  unauthorized: 401,
  invalid: 400,
  conflict: 409,
  rate_limited: 429,
  upstream: 502,
};

/**
 * `app.onError` for plain Hono routes. A domain error becomes its kind's
 * status with `{ error: { code, message, details? } }`; Hono's own
 * `HTTPException`s keep their response; anything else is a generic 500 with
 * no internals. Each failure is logged once, with the request ID.
 */
export function handleHttpError(fallbackLogger: Logger): ErrorHandler {
  return (error, c) => {
    const logger = c.get("logger") ?? fallbackLogger;

    if (isDomainError(error)) {
      logBoundaryError(logger, error);
      const { code, message, details } = error;
      return c.json(
        { error: { code, message, details } },
        HTTP_STATUS_BY_KIND[error.kind],
      );
    }

    if (error instanceof HTTPException) {
      logger.debug({ status: error.status }, error.message);
      return error.getResponse();
    }

    logBoundaryError(logger, error);
    return c.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: INTERNAL_ERROR_MESSAGE,
        },
      },
      500,
    );
  };
}
