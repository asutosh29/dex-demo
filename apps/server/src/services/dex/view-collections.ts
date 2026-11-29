import { z } from "zod";
import { inArray } from "drizzle-orm";
import { db } from "~/db/client";
import { collectionsTable } from "~/db/schema";
import { collectionService } from "~/services/collection.service";
import { Action, can } from "~/services/rbac";
import { collectionScope, type OperationActor } from "./actor";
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
 * - API key: the roots in the key's scope, then their direct sub-collections,
 *   each as `{ id, title, parentId }`.
 */
export async function viewCollections(actor: OperationActor) {
  if (actor.type === "user") {
    // TODO: Add Pagination
    const collections = await collectionService.getUserCollections(
      actor.userId,
    );
    return ok({ collections });
  }

  const roots = (collectionScope(actor) ?? [])
    .filter((c) => can(actor, Action.COLLECTION_READ, c.id))
    .map((c) => ({ id: c.id, title: c.title, parentId: null }));

  let children: Array<{ id: string; title: string; parentId: string }> = [];
  if (roots.length > 0) {
    const childRows = await db
      .select({
        id: collectionsTable.id,
        title: collectionsTable.title,
        parentId: collectionsTable.parentId,
      })
      .from(collectionsTable)
      .where(
        inArray(
          collectionsTable.parentId,
          roots.map((c) => c.id),
        ),
      );
    children = childRows.map((c) => ({
      id: c.id,
      title: c.title,
      parentId: c.parentId!,
    }));
  }

  return ok({ collections: [...roots, ...children] });
}
