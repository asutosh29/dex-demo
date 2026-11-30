import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { accessibleCollections } from "./access";
import type { OperationActor } from "./actor";
import { ok } from "./result";

export const viewCollectionsTool = {
  name: "view_collections",
  description: "View the list of collections you have access to",
  inputSchema: z.object({}),
};

/**
 * Lists the collections the actor can see.
 * - user: their root collections as `collections.getUserCollections` lists
 *   them (with role and sharing); sub-collections are not included.
 * - API key: the roots in the key's scope that its user is a member of, then
 *   their sub-collections, each as `{ id, title, parentId }`.
 */
export async function viewCollections(actor: OperationActor) {
  if (actor.type === "user") {
    // TODO: Add Pagination
    const collections = await collectionService.getUserCollections(
      actor.userId,
    );
    return ok({ collections });
  }

  return ok({ collections: await accessibleCollections(actor) });
}
