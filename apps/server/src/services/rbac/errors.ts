import { DomainError } from "~/services/errors/domain-error";
import type { Action } from "./types";

export type RbacErrorDetails = {
  /** The actor lacks the permission for `action`. */
  FORBIDDEN: { action: Action };
};

/**
 * The actor may not perform `action`. `message` lets a caller (e.g. the Dex
 * tools) say what to do next in its own words.
 */
export const forbidden = (
  action: Action,
  message = "You don't have permission to do that",
): DomainError<"FORBIDDEN"> =>
  new DomainError("forbidden", "FORBIDDEN", message, { details: { action } });
