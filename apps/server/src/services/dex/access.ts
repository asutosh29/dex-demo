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
 * narrowed by an API key's scope (a set of root ids) or, for an OAuth
 * connection, by the root ids granted for the read scope being exercised.
 * Sub-collections come in through the indexed `parent_id`; an item is visible
 * when it sits in any of these collections.
 */

/**
 * The effective root filter: the actor's inherent scope narrowed by an
 * optional `rootFilter`. OAuth tools pass the roots granted for their read
 * scope; chat and API-key callers omit it and keep their current behavior.
 */
function effectiveRoots(
  actor: ReadOperationActor,
  rootFilter?: string[],
): string[] | undefined {
  // An OAuth connection only ever sees the roots granted for the read scope
  // being exercised. Without one it sees nothing, so a service that forgets
  // to pass a filter cannot fall back to every granted collection.
  if (actor.type === "oauth") return rootFilter ?? [];

  const inherent = collectionScopeIds(actor);
  if (rootFilter === undefined) return inherent;
  if (inherent === undefined) return rootFilter;
  const allowed = new Set(inherent);
  return rootFilter.filter((id) => allowed.has(id));
}

/** Root ids the actor is a member of, narrowed by scope (a subquery). */
function accessibleRootIds(actor: ReadOperationActor, rootFilter?: string[]) {
  const roots = effectiveRoots(actor, rootFilter);
  return db
    .select({ id: userCollectionsTable.collectionId })
    .from(userCollectionsTable)
    .where(
      and(
        eq(userCollectionsTable.userId, actor.userId),
        roots ? inArray(userCollectionsTable.collectionId, roots) : undefined,
      ),
    );
}

/** Condition on `collectionsTable`: an accessible root or sub-collection. */
export function collectionIsAccessible(
  actor: ReadOperationActor,
  rootFilter?: string[],
): SQL {
  const roots = accessibleRootIds(actor, rootFilter);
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
  rootFilter?: string[],
): Promise<AccessibleCollection[]> {
  const rows = await db
    .select({
      id: collectionsTable.id,
      title: collectionsTable.title,
      parentId: collectionsTable.parentId,
    })
    .from(collectionsTable)
    .where(collectionIsAccessible(actor, rootFilter));
  return [
    ...rows.filter((c) => c.parentId === null),
    ...rows.filter((c) => c.parentId !== null),
  ];
}

/** Whether the actor can see `collectionId` (a root or a sub-collection). */
export async function canAccessCollection(
  actor: ReadOperationActor,
  collectionId: string,
  rootFilter?: string[],
): Promise<boolean> {
  const [row] = await db
    .select({ id: collectionsTable.id })
    .from(collectionsTable)
    .where(
      and(
        eq(collectionsTable.id, collectionId),
        collectionIsAccessible(actor, rootFilter),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Condition on `itemsTable`: the item sits in at least one collection the
 * actor can see.
 */
export function itemIsAccessible(
  actor: ReadOperationActor,
  rootFilter?: string[],
): SQL {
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
          collectionIsAccessible(actor, rootFilter),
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
  rootFilter?: string[],
): Promise<void> {
  if (!(await canAccessCollection(actor, collectionId, rootFilter))) {
    throw noAccessibleCollection(collectionId);
  }
}
