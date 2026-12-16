import { db, type DbTransaction } from "~/db/client";
import {
  collectionsTable,
  collectionItemsTable,
  userCollectionsTable,
  itemsTable,
  user,
} from "~/db/schema";
import {
  eq,
  and,
  inArray,
  notInArray,
  isNull,
  isNotNull,
  countDistinct,
  getTableColumns,
  asc,
  desc,
  gte,
  lt,
  sql,
} from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getActor, assertCan, Action } from "./rbac";
import { vectorIndexService } from "./search/vector-index.service";
import { alias } from "drizzle-orm/pg-core";
import { resolveCollection } from "./collection/resolve";
import { collectionNotFound, nestingTooDeep } from "./collection/errors";
import { TagGrouperAgent } from "./agent/tag";
import type { TagGroup } from "~/db/schema/collection-schema";
import { z } from "zod";

type DeleteCollectionOptions = {
  preserveItems?: boolean;
  destinationCollectionId?: string;
};

export class CollectionService {
  /**
   * Create a new collection. When `parentId` is provided, the new collection
   * becomes a sub-collection (one level only). Membership is inherited from
   * the parent, so no user_collections row is created for children.
   */
  async createCollection(userId: string, title: string, parentId?: string) {
    if (parentId) {
      const parent = await resolveCollection(parentId);
      if (!parent.isRoot) {
        throw nestingTooDeep(parent.id, parent.rootId);
      }

      const actor = await getActor(userId, parent.id);
      assertCan(actor, Action.COLLECTION_UPDATE);

      const result = await db.transaction(async (tx) => {
        const [collection] = await tx
          .insert(collectionsTable)
          .values({ title, parentId: parent.id })
          .returning();

        // Touch parent updatedAt so root-level sorting reflects this change.
        await tx
          .update(collectionsTable)
          .set({ updatedAt: new Date() })
          .where(eq(collectionsTable.id, parent.id));

        return collection;
      });

      return result;
    }

    const result = await db.transaction(async (tx) => {
      const [collection] = await tx
        .insert(collectionsTable)
        .values({ title })
        .returning();

      await tx.insert(userCollectionsTable).values({
        userId,
        collectionId: collection.id,
        role: "owner",
      });

      return collection;
    });

    return result;
  }

  /**
   * Return item counts for each top-level collection the user belongs to.
   * Count aggregates items directly attached to the root plus items in any
   * of its sub-collections.
   */
  async getCollectionsAndItemsCount(userId: string) {
    const childCollection = alias(collectionsTable, "child_collection");

    const result = db
      .select({
        id: collectionsTable.id,
        itemCount: countDistinct(collectionItemsTable.itemId),
      })
      .from(userCollectionsTable)
      .innerJoin(
        collectionsTable,
        eq(userCollectionsTable.collectionId, collectionsTable.id),
      )
      .leftJoin(
        childCollection,
        eq(childCollection.parentId, collectionsTable.id),
      )
      .leftJoin(
        collectionItemsTable,
        sql`${collectionItemsTable.collectionId} = ${collectionsTable.id} OR ${collectionItemsTable.collectionId} = ${childCollection.id}`,
      )
      .where(
        and(
          eq(userCollectionsTable.userId, userId),
          isNull(collectionsTable.parentId),
        ),
      )
      .groupBy(collectionsTable.id);

    return result;
  }

  async getUserCollections(
    userId: string,
    sortBy: "createdAt" | "updatedAt" | "title" = "createdAt",
    order: "asc" | "desc" = "desc",
  ) {
    // TODO: Add Pagination
    const ucMembers = alias(userCollectionsTable, "uc_members");

    const userCollections = await db
      .select({
        id: collectionsTable.id,
        title: collectionsTable.title,
        createdAt: collectionsTable.createdAt,
        isShared: gte(countDistinct(ucMembers.userId), 2),
        role: userCollectionsTable.role,
      })
      .from(userCollectionsTable)
      .where(
        and(
          eq(userCollectionsTable.userId, userId),
          isNull(collectionsTable.parentId),
        ),
      )
      .innerJoin(
        collectionsTable,
        eq(userCollectionsTable.collectionId, collectionsTable.id),
      )
      .leftJoin(ucMembers, eq(ucMembers.collectionId, collectionsTable.id))
      .leftJoin(user, eq(user.id, ucMembers.userId))
      .groupBy(collectionsTable.id, userCollectionsTable.role)
      .orderBy(
        order === "asc"
          ? collectionsTable[sortBy]
          : desc(collectionsTable[sortBy]),
      );

    return userCollections;
  }

  async getAllSubCollections(userId: string) {
    const rows = await db
      .select({
        id: collectionsTable.id,
        title: collectionsTable.title,
        parentId: collectionsTable.parentId,
      })
      .from(collectionsTable)
      .innerJoin(
        userCollectionsTable,
        eq(userCollectionsTable.collectionId, collectionsTable.parentId),
      )
      .where(
        and(
          eq(userCollectionsTable.userId, userId),
          isNotNull(collectionsTable.parentId),
        ),
      )
      .orderBy(asc(collectionsTable.title));

    return rows.filter(
      (row): row is { id: string; title: string; parentId: string } =>
        row.parentId !== null,
    );
  }

  /**
   * Get a single collection with its items. Works on roots and sub-collections.
   * Sub-collection callers get `parentId` set; root callers get a `children`
   * list with per-child item counts.
   */
  // TODO: optimize queries for infinite scroll
  async getCollection(
    collectionId: string,
    userId: string,
    limit?: number,
    cursor?: string,
  ) {
    // First check user has access to this collection
    const resolved = await resolveCollection(collectionId);

    const membership = await db.query.userCollectionsTable.findFirst({
      where: and(
        eq(userCollectionsTable.userId, userId),
        eq(userCollectionsTable.collectionId, resolved.rootId),
      ),
    });

    if (!membership) {
      throw collectionNotFound(collectionId);
    }

    // Build base query conditions
    const queryConditions = [
      eq(collectionItemsTable.collectionId, collectionId),
    ];

    // UUIDv7 IDs are time-sorted and unique — using id as cursor
    // gives stable, gap-free keyset pagination with no duplicates
    if (cursor) {
      queryConditions.push(lt(itemsTable.id, cursor));
    }

    const collection = await db.query.collectionsTable.findFirst({
      where: eq(collectionsTable.id, collectionId),
    });

    if (!collection) {
      throw collectionNotFound(collectionId);
    }

    const rawItemsQuery = db
      .select({
        ...getTableColumns(itemsTable),
      })
      .from(itemsTable)
      .innerJoin(
        collectionItemsTable,
        eq(itemsTable.id, collectionItemsTable.itemId),
      )
      .where(and(...queryConditions))
      .orderBy(desc(itemsTable.id));

    // Fetch +1 to detect next page
    const rawItems = limit
      ? await rawItemsQuery.limit(limit + 1)
      : await rawItemsQuery;

    let hasMore = false;
    let nextCursor: string | null = null;

    if (limit && rawItems.length > limit) {
      hasMore = true;
      rawItems.pop();
      const lastItem = rawItems[rawItems.length - 1];
      nextCursor = lastItem?.id ?? null;
    }

    // Children are only meaningful on roots (one-level nesting).
    let children: Array<{
      id: string;
      title: string;
      createdAt: Date;
      updatedAt: Date;
      itemCount: number;
    }> = [];

    if (resolved.isRoot) {
      const childRows = await db
        .select({
          id: collectionsTable.id,
          title: collectionsTable.title,
          createdAt: collectionsTable.createdAt,
          updatedAt: collectionsTable.updatedAt,
          itemCount: countDistinct(collectionItemsTable.itemId),
        })
        .from(collectionsTable)
        .leftJoin(
          collectionItemsTable,
          eq(collectionItemsTable.collectionId, collectionsTable.id),
        )
        .where(eq(collectionsTable.parentId, collectionId))
        .groupBy(collectionsTable.id)
        .orderBy(desc(collectionsTable.createdAt));

      children = childRows.map((c) => ({
        ...c,
        itemCount: Number(c.itemCount),
      }));
    }

    // Tag root-level items with subCollection: null, then pull in sub-collection
    // items tagged with their parent sub-collection so the UI can category-filter.
    type SubCollectionTag = { id: string; title: string } | null;
    type TaggedItem = (typeof rawItems)[number] & {
      subCollection: SubCollectionTag;
    };

    const rootItems: TaggedItem[] = rawItems.map((item) => ({
      ...item,
      subCollection: null,
    }));

    let subItems: TaggedItem[] = [];
    if (resolved.isRoot && children.length > 0) {
      const childIds = children.map((c) => c.id);
      const subCollectionAlias = alias(collectionsTable, "sub");
      const rows = await db
        .select({
          ...getTableColumns(itemsTable),
          subCollectionId: subCollectionAlias.id,
          subCollectionTitle: subCollectionAlias.title,
        })
        .from(itemsTable)
        .innerJoin(
          collectionItemsTable,
          eq(itemsTable.id, collectionItemsTable.itemId),
        )
        .innerJoin(
          subCollectionAlias,
          eq(collectionItemsTable.collectionId, subCollectionAlias.id),
        )
        .where(inArray(subCollectionAlias.id, childIds))
        .orderBy(desc(itemsTable.createdAt));

      subItems = rows.map(
        ({ subCollectionId, subCollectionTitle, ...item }) => ({
          ...item,
          subCollection: { id: subCollectionId, title: subCollectionTitle },
        }),
      );
    }

    return {
      ...collection,
      role: membership.role,
      items: [...rootItems, ...subItems],
      parentId: resolved.parentId,
      children,
      pagination: {
        hasMore,
        nextCursor,
      },
    };
  }

  /**
   * List direct sub-collections of a root collection.
   */
  async getSubCollections(parentId: string, userId: string) {
    const actor = await getActor(userId, parentId);
    assertCan(actor, Action.COLLECTION_READ);

    const resolved = await resolveCollection(parentId);
    if (!resolved.isRoot) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Sub-collections cannot contain further sub-collections",
      });
    }

    const children = await db
      .select({
        id: collectionsTable.id,
        title: collectionsTable.title,
        createdAt: collectionsTable.createdAt,
        updatedAt: collectionsTable.updatedAt,
        itemCount: countDistinct(collectionItemsTable.itemId),
      })
      .from(collectionsTable)
      .leftJoin(
        collectionItemsTable,
        eq(collectionItemsTable.collectionId, collectionsTable.id),
      )
      .where(eq(collectionsTable.parentId, parentId))
      .groupBy(collectionsTable.id)
      .orderBy(desc(collectionsTable.createdAt));

    return children.map((c) => ({ ...c, itemCount: Number(c.itemCount) }));
  }

  /**
   * Add item to collection
   */
  async addItemToCollection(
    collectionId: string,
    itemId: string,
    userId: string,
  ) {
    const actor = await getActor(userId, collectionId);
    assertCan(actor, Action.ITEM_ADD);

    const { rootId } = await resolveCollection(collectionId);

    await db.transaction((tx) =>
      this.linkItem(tx, { collectionId, rootId }, itemId),
    );

    return { success: true };
  }

  /**
   * Puts an existing item in a collection within `tx` (a no-op if it's
   * already there) and touches the root's updatedAt. No permission checks:
   * callers do those.
   */
  async linkItem(
    tx: DbTransaction,
    placement: { collectionId: string; rootId: string },
    itemId: string,
  ): Promise<void> {
    await tx
      .insert(collectionItemsTable)
      .values({ collectionId: placement.collectionId, itemId })
      .onConflictDoNothing();

    await tx
      .update(collectionsTable)
      .set({ updatedAt: new Date() })
      .where(eq(collectionsTable.id, placement.rootId));
  }

  /**
   * Remove item from collection
   */
  async removeItemFromCollection(
    collectionId: string,
    itemId: string,
    userId: string,
  ) {
    const actor = await getActor(userId, collectionId);

    const item = await db.query.itemsTable.findFirst({
      where: eq(itemsTable.id, itemId),
      with: {
        collections: true,
      },
    });

    if (!item) {
      throw new Error("Item not found");
    }

    const isCreator = item.creatorId === userId;
    if (isCreator) {
      assertCan(actor, Action.ITEM_DELETE_OWN);
    } else {
      assertCan(actor, Action.ITEM_DELETE_ANY);
    }

    const resolved = await resolveCollection(collectionId);

    const deletedOrphan = await db.transaction(async (tx) => {
      const removedMembership = await tx
        .delete(collectionItemsTable)
        .where(
          and(
            eq(collectionItemsTable.collectionId, collectionId),
            eq(collectionItemsTable.itemId, itemId),
          ),
        )
        .returning({ itemId: collectionItemsTable.itemId });

      if (removedMembership.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Item is not part of the selected collection",
        });
      }

      const remaining = item.collections.filter(
        (ci) => ci.collectionId !== collectionId,
      );
      const deletedOrphan = remaining.length === 0;
      if (deletedOrphan) {
        await tx.delete(itemsTable).where(eq(itemsTable.id, itemId));
      }

      await tx
        .update(collectionsTable)
        .set({ updatedAt: new Date() })
        .where(eq(collectionsTable.id, resolved.rootId));

      return deletedOrphan;
    });

    if (deletedOrphan) {
      vectorIndexService.delete(itemId);
    }

    return { success: true };
  }

  /**
   * Delete a collection. Root deletes cascade to sub-collections and remove
   * orphaned items. Sub-collection deletes can optionally preserve items by
   * moving them into another collection in the same root tree.
   */
  async deleteCollection(
    collectionId: string,
    userId: string,
    options: DeleteCollectionOptions = {},
  ) {
    const resolved = await resolveCollection(collectionId);
    const actor = await getActor(userId, collectionId);
    const preserveItems = Boolean(options.preserveItems);
    let destinationCollectionId: string | null = null;

    if (resolved.isRoot) {
      assertCan(actor, Action.COLLECTION_CHANGE_ROLES);

      if (preserveItems || options.destinationCollectionId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Item preservation is only supported when deleting sub-collections",
        });
      }
    } else {
      assertCan(actor, Action.COLLECTION_UPDATE);

      if (preserveItems) {
        destinationCollectionId =
          options.destinationCollectionId ?? resolved.rootId;

        if (destinationCollectionId === collectionId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Destination collection must be different from source",
          });
        }

        const destination = await resolveCollection(destinationCollectionId);
        if (destination.rootId !== resolved.rootId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Destination collection must belong to the same root collection",
          });
        }

        const destinationActor = await getActor(
          userId,
          destinationCollectionId,
        );
        assertCan(destinationActor, Action.ITEM_ADD);
      } else if (options.destinationCollectionId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Destination collection requires preserveItems=true",
        });
      }
    }

    const deletedOrphanIds = await db.transaction(async (tx) => {
      if (resolved.isRoot) {
        const children = await tx
          .select({ id: collectionsTable.id })
          .from(collectionsTable)
          .where(eq(collectionsTable.parentId, collectionId));

        const idsToRemove = [collectionId, ...children.map((c) => c.id)];

        // Items whose only memberships lie inside the removed tree get hard-deleted
        // alongside the collection so nothing is orphaned in the items table.
        const candidates = await tx
          .selectDistinct({ itemId: collectionItemsTable.itemId })
          .from(collectionItemsTable)
          .where(inArray(collectionItemsTable.collectionId, idsToRemove));

        let orphanIds: string[] = [];
        if (candidates.length > 0) {
          const candidateIds = candidates.map((r) => r.itemId);
          const survivors = await tx
            .selectDistinct({ itemId: collectionItemsTable.itemId })
            .from(collectionItemsTable)
            .where(
              and(
                inArray(collectionItemsTable.itemId, candidateIds),
                notInArray(collectionItemsTable.collectionId, idsToRemove),
              ),
            );
          const surviving = new Set(survivors.map((r) => r.itemId));
          orphanIds = candidateIds.filter((id) => !surviving.has(id));
        }

        await tx
          .delete(collectionsTable)
          .where(eq(collectionsTable.id, collectionId));

        if (orphanIds.length > 0) {
          await tx.delete(itemsTable).where(inArray(itemsTable.id, orphanIds));
        }

        return orphanIds;
      }

      let orphanIds: string[] = [];
      if (preserveItems && destinationCollectionId) {
        const sourceItems = await tx
          .selectDistinct({ itemId: collectionItemsTable.itemId })
          .from(collectionItemsTable)
          .where(eq(collectionItemsTable.collectionId, collectionId));

        if (sourceItems.length > 0) {
          await tx
            .insert(collectionItemsTable)
            .values(
              sourceItems.map((row) => ({
                collectionId: destinationCollectionId,
                itemId: row.itemId,
              })),
            )
            .onConflictDoNothing();
        }
      } else {
        const candidates = await tx
          .selectDistinct({ itemId: collectionItemsTable.itemId })
          .from(collectionItemsTable)
          .where(eq(collectionItemsTable.collectionId, collectionId));

        if (candidates.length > 0) {
          const candidateIds = candidates.map((r) => r.itemId);
          const survivors = await tx
            .selectDistinct({ itemId: collectionItemsTable.itemId })
            .from(collectionItemsTable)
            .where(
              and(
                inArray(collectionItemsTable.itemId, candidateIds),
                notInArray(collectionItemsTable.collectionId, [collectionId]),
              ),
            );
          const surviving = new Set(survivors.map((r) => r.itemId));
          orphanIds = candidateIds.filter((id) => !surviving.has(id));
        }
      }

      await tx
        .delete(collectionsTable)
        .where(eq(collectionsTable.id, collectionId));

      if (orphanIds.length > 0) {
        await tx.delete(itemsTable).where(inArray(itemsTable.id, orphanIds));
      }

      if (!resolved.isRoot) {
        await tx
          .update(collectionsTable)
          .set({ updatedAt: new Date() })
          .where(eq(collectionsTable.id, resolved.rootId));
      }

      return orphanIds;
    });

    for (const id of deletedOrphanIds) {
      vectorIndexService.delete(id);
    }

    return { success: true };
  }

  /**
   * Update collection title
   */
  async updateCollection(collectionId: string, userId: string, title: string) {
    const actor = await getActor(userId, collectionId);
    assertCan(actor, Action.COLLECTION_UPDATE);

    const resolved = await resolveCollection(collectionId);
    const now = new Date();

    const [updated] = await db.transaction(async (tx) => {
      const [collection] = await tx
        .update(collectionsTable)
        .set({ title, updatedAt: now })
        .where(eq(collectionsTable.id, collectionId))
        .returning();

      if (!resolved.isRoot) {
        await tx
          .update(collectionsTable)
          .set({ updatedAt: now })
          .where(eq(collectionsTable.id, resolved.rootId));
      }

      return [collection];
    });

    return updated;
  }

  /**
   * Move a sub-collection to a different root. v1: only child -> root swaps.
   */
  async moveCollection(
    collectionId: string,
    newParentId: string,
    userId: string,
  ) {
    const source = await resolveCollection(collectionId);
    if (source.isRoot) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Only sub-collections can be moved",
      });
    }

    const target = await resolveCollection(newParentId);
    if (!target.isRoot) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Target must be a root collection",
      });
    }

    if (source.parentId === target.id) {
      return { success: true };
    }

    const oldRootActor = await getActor(userId, source.rootId);
    assertCan(oldRootActor, Action.COLLECTION_UPDATE);

    const newRootActor = await getActor(userId, target.id);
    assertCan(newRootActor, Action.COLLECTION_UPDATE);

    const oldRootId = source.rootId;

    await db.transaction(async (tx) => {
      await tx
        .update(collectionsTable)
        .set({ parentId: target.id })
        .where(eq(collectionsTable.id, collectionId));

      await tx
        .update(collectionsTable)
        .set({ updatedAt: new Date() })
        .where(inArray(collectionsTable.id, [oldRootId, target.id]));
    });

    return { success: true };
  }

  /**
   * Copy item to another collection
   */
  async copyItemToCollection(
    itemId: string,
    fromCollectionId: string,
    toCollectionId: string,
    userId: string,
  ) {
    const fromActor = await getActor(userId, fromCollectionId);
    const toActor = await getActor(userId, toCollectionId);

    assertCan(fromActor, Action.ITEM_COPY);
    assertCan(toActor, Action.ITEM_ADD);

    const existing = await db.query.collectionItemsTable.findFirst({
      where: and(
        eq(collectionItemsTable.collectionId, toCollectionId),
        eq(collectionItemsTable.itemId, itemId),
      ),
    });

    if (existing) {
      throw new Error("Item already exists in target collection");
    }

    const toRoot = (await resolveCollection(toCollectionId)).rootId;

    await db.transaction(async (tx) => {
      await tx.insert(collectionItemsTable).values({
        collectionId: toCollectionId,
        itemId,
      });

      await tx
        .update(collectionsTable)
        .set({ updatedAt: new Date() })
        .where(eq(collectionsTable.id, toRoot));
    });

    return { success: true };
  }

  /**
   * Move item from one collection to another
   */
  async moveItemBetweenCollections(
    itemId: string,
    fromCollectionId: string,
    toCollectionId: string,
    userId: string,
  ) {
    const fromActor = await getActor(userId, fromCollectionId);
    const toActor = await getActor(userId, toCollectionId);

    assertCan(fromActor, Action.ITEM_MOVE);
    assertCan(toActor, Action.ITEM_ADD);

    const existing = await db.query.collectionItemsTable.findFirst({
      where: and(
        eq(collectionItemsTable.collectionId, toCollectionId),
        eq(collectionItemsTable.itemId, itemId),
      ),
    });

    if (existing) {
      throw new Error("Item already exists in target collection");
    }

    const fromRoot = (await resolveCollection(fromCollectionId)).rootId;
    const toRoot = (await resolveCollection(toCollectionId)).rootId;

    await db.transaction(async (tx) => {
      const movedMembership = await tx
        .update(collectionItemsTable)
        .set({ collectionId: toCollectionId })
        .where(
          and(
            eq(collectionItemsTable.collectionId, fromCollectionId),
            eq(collectionItemsTable.itemId, itemId),
          ),
        )
        .returning({ itemId: collectionItemsTable.itemId });

      if (movedMembership.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Item is not part of the source collection",
        });
      }

      const rootIds = Array.from(new Set([fromRoot, toRoot]));
      await tx
        .update(collectionsTable)
        .set({ updatedAt: new Date() })
        .where(inArray(collectionsTable.id, rootIds));
    });

    return { success: true };
  }

  /**
   * @deprecated Unused in UI; tag organization will move to content-aware ingest steering.
   * Clusters all tags across a root collection (and its sub-collections) into
   * 5-8 clean display groups using Groq, persisting them on `collections.tag_groups`.
   */
  async refreshTagGroups(
    collectionId: string,
    userId: string,
  ): Promise<TagGroup[]> {
    const resolved = await resolveCollection(collectionId);
    const rootId = resolved.rootId;

    const actor = await getActor(userId, rootId);
    assertCan(actor, Action.COLLECTION_UPDATE);

    const tagRows = await db.execute<{ tag: string; cnt: number }>(sql`
      SELECT tag, count(*)::int AS cnt
      FROM (
        SELECT lower(trim(unnest(${itemsTable.tags}))) AS tag
        FROM ${itemsTable}
        INNER JOIN ${collectionItemsTable}
          ON ${collectionItemsTable.itemId} = ${itemsTable.id}
        INNER JOIN ${collectionsTable}
          ON ${collectionsTable.id} = ${collectionItemsTable.collectionId}
        WHERE ${collectionsTable.id} = ${rootId}
           OR ${collectionsTable.parentId} = ${rootId}
      ) t
      WHERE tag <> ''
      GROUP BY tag
      ORDER BY cnt DESC, tag ASC
    `);

    if (tagRows.length === 0) {
      await db
        .update(collectionsTable)
        .set({ tagGroups: [] })
        .where(eq(collectionsTable.id, rootId));
      return [];
    }

    const formattedTags = tagRows.map((r) => `${r.tag} (${r.cnt})`).join(", ");
    const result = await TagGrouperAgent.generate(
      `Tags in this collection (with item counts):\n${formattedTags}`,
      {
        modelSettings: {
          maxOutputTokens: 4096,
        },
        providerOptions: {
          groq: {
            reasoningEffort: "low",
          },
        },
        structuredOutput: {
          jsonPromptInjection: true,
          schema: z.object({
            groups: z.array(
              z.object({
                label: z.string(),
                tags: z.array(z.string()),
              }),
            ),
          }),
        },
      },
    );

    const groups: TagGroup[] = (result.object?.groups ?? [])
      .map((g) => ({
        label: g.label.trim(),
        tags: Array.from(
          new Set(
            g.tags
              .map((t) => t.trim().toLowerCase())
              .filter((t) => t.length > 0),
          ),
        ),
      }))
      .filter((g) => g.label.length > 0 && g.tags.length > 0);

    await db
      .update(collectionsTable)
      .set({ tagGroups: groups })
      .where(eq(collectionsTable.id, rootId));

    return groups;
  }
}

export const collectionService = new CollectionService();
