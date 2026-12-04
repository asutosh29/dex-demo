import { z } from "zod";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  userCollectionsTable,
} from "~/db/schema";
import { assertCanAccessCollection } from "./access";
import type { ReadOperationActor } from "./actor";
import { decodeCollectionCursor, encodeCollectionCursor } from "./cursor";
import { checkBounds, checkCollectionId } from "./input";
import type { Role } from "~/services/rbac";
import { placedItemViews, type PlacedItemView } from "./item-view";
import { ok, pageNote, type OperationResult } from "./result";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

export const getCollectionItemsTool = {
  name: "get_collection_items",
  description:
    "Get one page of a collection's items, newest first. For a root collection this includes the items of its sub-collections; for a sub-collection, only its own items. Each item appears once, with `placements` listing the collections it sits in.",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe(
        "ID of the collection to fetch items from, as returned by view_collections",
      ),
    limit: z
      .number()
      .nullish()
      .describe(
        `Number of items to fetch: a whole number from 1 to ${MAX_LIMIT}. Recommended: 10-25. Pass null (or omit it) for the default of ${DEFAULT_LIMIT}.`,
      ),
    cursor: z
      .string()
      .nullish()
      .describe(
        "Pagination cursor from a previous call's pagination.nextCursor for the same collection. Pass null (or omit it) on the first call.",
      ),
  }),
};

export type GetCollectionItemsInput = z.infer<
  typeof getCollectionItemsTool.inputSchema
>;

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
  actor: ReadOperationActor,
  input: GetCollectionItemsInput,
  rootFilter?: string[],
): Promise<
  OperationResult<{
    success: true;
    message?: string;
    pagination: { hasMore: boolean; nextCursor: string | null };
    collection: {
      id: string;
      title: string;
      role: Role | null;
      resultCount: number;
      items: PlacedItemView[];
    };
  }>
> {
  const collectionId = checkCollectionId("collectionId", input.collectionId);
  const limit =
    checkBounds("limit", input.limit, 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
  const after = input.cursor
    ? decodeCollectionCursor(input.cursor, collectionId)
    : undefined;
  await assertCanAccessCollection(actor, collectionId, rootFilter);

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
    success: true as const,
    ...pageNote(page.length, hasMore),
    pagination: { hasMore, nextCursor },
    collection: {
      id: collection.id,
      title: collection.title,
      role: membership?.role ?? null,
      resultCount: page.length,
      items: await placedItemViews(actor, page, rootFilter),
    },
  });
}
