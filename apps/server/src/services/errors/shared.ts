import { DomainError } from "./domain-error";

/** Codes not owned by a single domain. */
export type SharedErrorDetails = {
  INVALID_INPUT: undefined;
  UNAUTHORIZED: undefined;
};

export const invalidInput = (message: string): DomainError<"INVALID_INPUT"> =>
  new DomainError("invalid", "INVALID_INPUT", message);

export const unauthorized = (
  message = "You must be logged in to access this resource",
): DomainError<"UNAUTHORIZED"> =>
  new DomainError("unauthorized", "UNAUTHORIZED", message);
