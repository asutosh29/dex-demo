import type { DomainErrorCode, DomainErrorDetails } from "./domain-error";

/** The code for any failure that isn't a domain error. */
export const INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR";

/** Every code an error body can carry. */
export type ErrorBodyCode = DomainErrorCode | typeof INTERNAL_SERVER_ERROR;

/**
 * The one error body every transport sends outside tRPC: Hono routes, the
 * chat stream's error part and the agent/MCP tools.
 */
export type ErrorBody = {
  error: {
    code: ErrorBodyCode;
    message: string;
    details?: DomainErrorDetails[DomainErrorCode];
  };
};

/** Builds `{ error: { code, message, details? } }`; `details` only when set. */
export function errorBody(
  code: ErrorBodyCode,
  message: string,
  details?: DomainErrorDetails[DomainErrorCode],
): ErrorBody {
  return {
    error: { code, message, ...(details !== undefined && { details }) },
  };
}
