import type { SharedErrorDetails } from "./shared";
import type { RbacErrorDetails } from "~/services/rbac/errors";
import type { CollectionErrorDetails } from "~/services/collection/errors";
import type { ThreadErrorDetails } from "~/services/thread/errors";
import type { WaitlistErrorDetails } from "~/services/waitlist.service";
import type { ChatErrorDetails } from "~/services/chat/errors";
import type { FreeAllowanceErrorDetails } from "~/services/free-allowance/errors";

/**
 * What sort of failure an error is. Each transport boundary maps a kind to
 * its own status (tRPC code, HTTP status); a new kind is one row per map.
 */
export type ErrorKind =
  | "not_found"
  | "forbidden"
  | "unauthorized"
  | "invalid"
  | "conflict"
  | "rate_limited"
  | "upstream";

/**
 * Every domain error code, mapped to the details it carries (`undefined`
 * when it carries none). Codes are owned by their domain module, which
 * exports its own map; a new domain adds its map here.
 */
export type DomainErrorDetails = SharedErrorDetails &
  RbacErrorDetails &
  CollectionErrorDetails &
  ThreadErrorDetails &
  WaitlistErrorDetails &
  ChatErrorDetails &
  FreeAllowanceErrorDetails;

export type DomainErrorCode = keyof DomainErrorDetails;

/** Details are optional for codes whose details may be `undefined`. */
type DomainErrorOptions<C extends DomainErrorCode> =
  undefined extends DomainErrorDetails[C]
    ? [options?: { details?: DomainErrorDetails[C]; cause?: unknown }]
    : [options: { details: DomainErrorDetails[C]; cause?: unknown }];

/**
 * An expected failure in the domain: `kind` decides the transport status,
 * `code` says exactly what went wrong, and `message` is safe to show to the
 * caller. Framework-free, so any service can throw it.
 */
export class DomainError<
  C extends DomainErrorCode = DomainErrorCode,
> extends Error {
  override readonly name = "DomainError";
  readonly kind: ErrorKind;
  readonly code: C;
  readonly details: DomainErrorDetails[C];

  constructor(
    kind: ErrorKind,
    code: C,
    message: string,
    ...[options]: DomainErrorOptions<C>
  ) {
    super(message, { cause: options?.cause });
    this.kind = kind;
    this.code = code;
    this.details = options?.details as DomainErrorDetails[C];
  }
}

/** True for any domain error, or only for one with the given code. */
export function isDomainError(error: unknown): error is DomainError;
export function isDomainError<C extends DomainErrorCode>(
  error: unknown,
  code: C,
): error is DomainError<C>;
export function isDomainError(
  error: unknown,
  code?: DomainErrorCode,
): error is DomainError {
  return (
    error instanceof DomainError && (code === undefined || error.code === code)
  );
}
