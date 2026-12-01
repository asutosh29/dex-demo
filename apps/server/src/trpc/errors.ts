import {
  TRPCError,
  type TRPC_ERROR_CODE_KEY,
  type TRPCDefaultErrorShape as DefaultErrorShape,
} from "@trpc/server";
import type { Logger } from "pino";
import {
  INTERNAL_ERROR_MESSAGE,
  logBoundaryError,
} from "~/lib/error-reporting";
import {
  isDomainError,
  type DomainErrorCode,
  type DomainErrorDetails,
  type ErrorKind,
} from "~/services/errors";

const TRPC_CODE_BY_KIND: Record<ErrorKind, TRPC_ERROR_CODE_KEY> = {
  not_found: "NOT_FOUND",
  forbidden: "FORBIDDEN",
  unauthorized: "UNAUTHORIZED",
  invalid: "BAD_REQUEST",
  conflict: "CONFLICT",
  rate_limited: "TOO_MANY_REQUESTS",
  upstream: "BAD_GATEWAY",
};

/**
 * Turns a domain error thrown by a procedure into a tRPC error with its
 * kind's code, keeping the domain error as the cause. Anything else is
 * returned unchanged.
 */
export function toTRPCError(error: TRPCError): TRPCError {
  const { cause } = error;
  if (!isDomainError(cause)) return error;
  return new TRPCError({
    code: TRPC_CODE_BY_KIND[cause.kind],
    message: cause.message,
    cause,
  });
}

/** Error data sent to clients: a domain code, or tRPC's own for other errors. */
export type ErrorData = {
  code: DomainErrorCode | TRPC_ERROR_CODE_KEY;
  httpStatus: number;
  path?: string;
  details?: DomainErrorDetails[DomainErrorCode];
};

/**
 * Exposes a domain error's code (and details) as `data.code`. Unexpected
 * failures get a generic message; no error ever carries a stack.
 */
export function formatError({
  shape,
  error,
}: {
  shape: DefaultErrorShape;
  error: TRPCError;
}): Omit<DefaultErrorShape, "data"> & { data: ErrorData } {
  const { code, httpStatus, path } = shape.data;
  const data: ErrorData = { code, httpStatus, path };
  if (isDomainError(error.cause)) {
    return {
      ...shape,
      data: { ...data, code: error.cause.code, details: error.cause.details },
    };
  }
  if (error.code === "INTERNAL_SERVER_ERROR") {
    return { ...shape, message: INTERNAL_ERROR_MESSAGE, data };
  }
  return { ...shape, data };
}

/**
 * The tRPC adapter's `onError`: logs each failed call once. Domain errors and
 * deliberate tRPC errors are expected; only internal errors log at `error`.
 */
export function logTRPCError(
  logger: Logger,
): (opts: { error: TRPCError; path?: string }) => void {
  return ({ error, path }) => {
    if (isDomainError(error.cause)) {
      logBoundaryError(logger, error.cause, { path });
    } else if (error.code === "INTERNAL_SERVER_ERROR") {
      logBoundaryError(logger, error.cause ?? error, { path });
    } else {
      logger.debug({ path, code: error.code }, error.message);
    }
  };
}
