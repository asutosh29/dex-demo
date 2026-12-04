import { and, eq, exists, inArray, or, type SQL } from "drizzle-orm";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  userCollectionsTable,
} from "~/db/schema";
import { collectionScopeIds, type ReadOperationActor } from "./actor";
import { noAccessibleCollection } from "./errors";

/*
 * The one access rule for agent and MCP tools: the actor sees a collection
 * when its root has a `user_collections` row for the actor's user (any role),
 * narrowed by an API key's scope (a set of root ids). Sub-collections come in
 * through the indexed `parent_id`; an item is visible when it sits in any of
 * these collections.
 */

/** Root ids the actor is a member of, narrowed by key scope (a subquery). */
function accessibleRootIds(actor: ReadOperationActor) {
  const scope = collectionScopeIds(actor);
  return db
    .select({ id: userCollectionsTable.collectionId })
    .from(userCollectionsTable)
    .where(
      and(
        eq(userCollectionsTable.userId, actor.userId),
        scope ? inArray(userCollectionsTable.collectionId, scope) : undefined,
      ),
    );
}

/** Condition on `collectionsTable`: an accessible root or sub-collection. */
export function collectionIsAccessible(actor: ReadOperationActor): SQL {
  const roots = accessibleRootIds(actor);
  return or(
    inArray(collectionsTable.id, roots),
    inArray(collectionsTable.parentId, roots),
  )!;
}

export type AccessibleCollection = {
  id: string;
  title: string;
  parentId: string | null;
};

/** Every collection the actor can see, roots first. */
export async function accessibleCollections(
  actor: ReadOperationActor,
): Promise<AccessibleCollection[]> {
  const rows = await db
    .select({
      id: collectionsTable.id,
      title: collectionsTable.title,
      parentId: collectionsTable.parentId,
    })
    .from(collectionsTable)
    .where(collectionIsAccessible(actor));
  return [
    ...rows.filter((c) => c.parentId === null),
    ...rows.filter((c) => c.parentId !== null),
  ];
}

/** Whether the actor can see `collectionId` (a root or a sub-collection). */
export async function canAccessCollection(
  actor: ReadOperationActor,
  collectionId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: collectionsTable.id })
    .from(collectionsTable)
    .where(
      and(eq(collectionsTable.id, collectionId), collectionIsAccessible(actor)),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Condition on `itemsTable`: the item sits in at least one collection the
 * actor can see.
 */
export function itemIsAccessible(actor: ReadOperationActor): SQL {
  return exists(
    db
      .select({ id: collectionItemsTable.itemId })
      .from(collectionItemsTable)
      .innerJoin(
        collectionsTable,
        eq(collectionItemsTable.collectionId, collectionsTable.id),
      )
      .where(
        and(
          eq(collectionItemsTable.itemId, itemsTable.id),
          collectionIsAccessible(actor),
        ),
      ),
  );
}

/**
 * Throws `COLLECTION_NOT_FOUND` unless the actor can see `collectionId`; a
 * missing collection and an inaccessible one get the same answer.
 */
export async function assertCanAccessCollection(
  actor: ReadOperationActor,
  collectionId: string,
): Promise<void> {
  if (!(await canAccessCollection(actor, collectionId))) {
    throw noAccessibleCollection(collectionId);
  }
}
