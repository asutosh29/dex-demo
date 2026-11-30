import { DomainError } from "~/services/errors";
import type { Action } from "~/services/rbac";

/*
 * Refusals the Dex tools return to the agent or an MCP client. Each message
 * says what happened, names the IDs involved and says what to do next.
 */

/**
 * A collection that doesn't exist and one the caller can't access read the
 * same, so a tool never reveals that someone else's collection exists.
 */
export const noAccessibleCollection = (collectionId: string) =>
  new DomainError(
    "not_found",
    "COLLECTION_NOT_FOUND",
    `No collection ${collectionId} you can access. Call view_collections to list yours.`,
    { details: { collectionId } },
  );

/** The caller can see the collection but may not do this there. */
export const toolForbidden = (action: Action, message: string) =>
  new DomainError("forbidden", "FORBIDDEN", message, { details: { action } });
