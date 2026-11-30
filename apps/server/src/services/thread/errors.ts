import { DomainError } from "~/services/errors/domain-error";

export type ThreadErrorDetails = {
  /** Missing or someone else's thread; the two are never told apart. */
  THREAD_NOT_FOUND: { threadId: string };
};

export type ThreadErrorCode = keyof ThreadErrorDetails;

export const threadNotFound = (threadId: string) =>
  new DomainError("not_found", "THREAD_NOT_FOUND", "Thread not found", {
    details: { threadId },
  });
