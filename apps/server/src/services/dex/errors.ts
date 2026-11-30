import { nestingTooDeep } from "~/services/collection/errors";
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

/** `parentId` is a sub-collection; names its root, which the caller can see. */
export const nestingTooDeepUnder = (
  parentId: string,
  root: { id: string; title: string },
) =>
  nestingTooDeep(
    parentId,
    root.id,
    `Collection ${parentId} is already a sub-collection, and collections nest only one level deep. To create a sibling, use its root "${root.title}" (${root.id}) as parentId; or ask the user where it should go.`,
  );

/** The caller can see the collection but may not do this there. */
export const toolForbidden = (action: Action, message: string) =>
  new DomainError("forbidden", "FORBIDDEN", message, { details: { action } });
