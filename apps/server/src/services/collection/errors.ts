import { DomainError } from "~/services/errors/domain-error";

export type CollectionErrorDetails = {
  /** Missing or not accessible to the caller; the two are never told apart. */
  COLLECTION_NOT_FOUND: { collectionId: string };
  /** `collectionId` is a sub-collection, so it can't hold sub-collections. */
  NESTING_TOO_DEEP: { collectionId: string; rootId: string };
};

export const collectionNotFound = (
  collectionId: string,
): DomainError<"COLLECTION_NOT_FOUND"> =>
  new DomainError(
    "not_found",
    "COLLECTION_NOT_FOUND",
    "Collection not found or access denied",
    { details: { collectionId } },
  );

/**
 * Creating under a sub-collection. `message` lets a caller (e.g. the Dex
 * tools) say what to do next in its own words.
 */
export const nestingTooDeep = (
  collectionId: string,
  rootId: string,
  message = "Cannot nest sub-collections more than one level deep",
): DomainError<"NESTING_TOO_DEEP"> =>
  new DomainError("invalid", "NESTING_TOO_DEEP", message, {
    details: { collectionId, rootId },
  });
