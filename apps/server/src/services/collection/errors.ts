import { DomainError } from "~/services/errors/domain-error";

export type CollectionErrorDetails = {
  /** Missing or not accessible to the caller; the two are never told apart. */
  COLLECTION_NOT_FOUND: { collectionId: string };
};

export type CollectionErrorCode = keyof CollectionErrorDetails;

export const collectionNotFound = (collectionId: string) =>
  new DomainError(
    "not_found",
    "COLLECTION_NOT_FOUND",
    "Collection not found or access denied",
    { details: { collectionId } },
  );
