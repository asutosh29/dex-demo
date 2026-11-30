import { DomainError } from "~/services/errors/domain-error";
import type { Action } from "./types";

export type RbacErrorDetails = {
  /** The actor lacks the permission for `action`. */
  FORBIDDEN: { action: Action };
};

export type RbacErrorCode = keyof RbacErrorDetails;

export const forbidden = (action: Action) =>
  new DomainError(
    "forbidden",
    "FORBIDDEN",
    "You don't have permission to do that",
    { details: { action } },
  );
