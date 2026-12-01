import { DomainError } from "~/services/errors/domain-error";

export type ThreadErrorDetails = {
  /** Missing or someone else's thread; the two are never told apart. */
  THREAD_NOT_FOUND: { threadId: string };
  /** The Dex agent or its memory, where threads live, isn't available. */
  THREAD_STORE_UNAVAILABLE: undefined;
};

export const threadNotFound = (
  threadId: string,
): DomainError<"THREAD_NOT_FOUND"> =>
  new DomainError("not_found", "THREAD_NOT_FOUND", "Thread not found", {
    details: { threadId },
  });

/** `cause` says what was missing; it is logged, never shown. */
export const threadStoreUnavailable = (
  cause: string,
): DomainError<"THREAD_STORE_UNAVAILABLE"> =>
  new DomainError(
    "upstream",
    "THREAD_STORE_UNAVAILABLE",
    "Chat history is unavailable right now. Try again later.",
    { cause },
  );
