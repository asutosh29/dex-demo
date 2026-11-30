import { z } from "zod";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  userCollectionsTable,
} from "~/db/schema";
import { canAccessCollection } from "./access";
import type { OperationActor } from "./actor";
import { decodeCollectionCursor, encodeCollectionCursor } from "./cursor";
import { placedItemViews } from "./item-view";
import { fail, ok } from "./result";

export const getCollectionItemsTool = {
  name: "get_collection_items",
  description:
    "Get one page of a collection's items, newest first. For a root collection this includes the items of its sub-collections; for a sub-collection, only its own items. Each item appears once, with `placements` listing the collections it sits in.",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe("ID of the collection to fetch items from"),
    limit: z
      .number()
      .min(1)
      .max(50)
      .optional()
      .describe(
        "Number of items to fetch. Min: 1, Max: 50. Recommended: 10-25.",
      ),
    cursor: z
      .string()
      .optional()
      .describe(
        "Pagination cursor from a previous call's pagination.nextCursor for the same collection. Do not provide on the first call.",
      ),
  }),
};

export type GetCollectionItemsInput = z.infer<
  typeof getCollectionItemsTool.inputSchema
>;

const DEFAULT_LIMIT = 25;

/**
 * One page of a collection's items. The collection, a root or a
 * sub-collection, must be one the actor can see: its root is one they're a
 * member of and, for an API key, in the key's scope.
 *
 * Items are ordered newest first by when they were added; an item in
 * several of a root's sub-collections counts once, at its latest add, with
 * the item id as tiebreak. This is the tools' own query: the web app's
 * `collections.get` view is separate and unchanged.
 */
export async function getCollectionItems(
  actor: OperationActor,
  { collectionId, limit = DEFAULT_LIMIT, cursor }: GetCollectionItemsInput,
) {
  const after = cursor
    ? decodeCollectionCursor(cursor, collectionId)
    : undefined;

  if (!(await canAccessCollection(actor, collectionId))) {
    return actor.type === "api_key"
      ? fail("Permission denied: You don't have access to this collection", {
          collectionId,
        })
      : fail("Collection not found or access denied");
  }

  const [collection] = await db
    .select({
      id: collectionsTable.id,
      title: collectionsTable.title,
      parentId: collectionsTable.parentId,
    })
    .from(collectionsTable)
    .where(eq(collectionsTable.id, collectionId));
  const [membership] = await db
    .select({ role: userCollectionsTable.role })
    .from(userCollectionsTable)
    .where(
      and(
        eq(userCollectionsTable.userId, actor.userId),
        eq(
          userCollectionsTable.collectionId,
          collection.parentId ?? collection.id,
        ),
      ),
    );

  // The collection and, for a root, its sub-collections (nesting is one
  // level deep, so a sub-collection has none).
  const scope = db
    .select({ id: collectionsTable.id })
    .from(collectionsTable)
    .where(
      or(
        eq(collectionsTable.id, collectionId),
        eq(collectionsTable.parentId, collectionId),
      ),
    );
  const addedAt = sql`max(${collectionItemsTable.addedAt})`;

  const rows = await db
    .select({
      id: itemsTable.id,
      title: itemsTable.title,
      url: itemsTable.url,
      tldr: itemsTable.tldr,
      tags: itemsTable.tags,
      // As text: Postgres keeps microseconds, a JS Date would drop them.
      sortKey: sql<string>`${addedAt}::text`,
    })
    .from(itemsTable)
    .innerJoin(
      collectionItemsTable,
      eq(collectionItemsTable.itemId, itemsTable.id),
    )
    .where(inArray(collectionItemsTable.collectionId, scope))
    .groupBy(itemsTable.id)
    .having(
      after
        ? sql`(${addedAt}, ${itemsTable.id}) < (${after.sortKey}::timestamp, ${after.itemId})`
        : undefined,
    )
    .orderBy(desc(addedAt), desc(itemsTable.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    hasMore && last
      ? encodeCollectionCursor({
          collectionId,
          sortKey: last.sortKey,
          itemId: last.id,
        })
      : null;

  return ok({
    success: true,
    pagination: { hasMore, nextCursor },
    collection: {
      id: collection.id,
      title: collection.title,
      role: membership?.role ?? null,
      resultCount: page.length,
      items: await placedItemViews(actor, page),
    },
  });
}
