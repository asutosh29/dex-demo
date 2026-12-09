import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type DbTransaction } from "~/db/client";
import { collectionItemsTable, itemsTable } from "~/db/schema";
import { resolveCollection } from "~/services/collection/resolve";
import { collectionService } from "~/services/collection.service";
import { itemService, type ItemPlacement } from "~/services/item.service";
import { Action, can, getActor } from "~/services/rbac";
import { forbidden } from "~/services/rbac/errors";
import { vectorIndexService } from "~/services/search/vector-index.service";
import { assertCanAccessCollection, itemIsAccessible } from "./access";
import type { OperationActor } from "./actor";
import { checkCollectionId, checkUrl } from "./input";
import { placedItemViews, type PlacedItemView } from "./item-view";
import { ok, type OperationResult } from "./result";

export const addItemToCollectionTool = {
  name: "add_item_to_collection",
  description:
    "Add a single item to a specified collection if you have permission. If the URL is already saved in a collection you can see, that item is linked into this collection instead of duplicated (alreadyExisted: true); placements lists every collection that holds it.",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe(
        "ID of the collection to add the item to, as returned by view_collections",
      ),
    url: z
      .string()
      .describe("http(s) URL of the item to add, e.g. https://example.com"),
  }),
};

export type AddItemToCollectionInput = z.infer<
  typeof addItemToCollectionTool.inputSchema
>;

type Executor = typeof db | DbTransaction;
type Item = typeof itemsTable.$inferSelect;

/**
 * Saves `url` into the collection, which must be one the actor can see (for
 * an API key, under a root in its scope; sub-collections inherit their
 * root's grant) and where they may add items. An item with the same URL in
 * a collection the actor can see is linked in rather than created again; a
 * match only in collections they can't see is ignored, so nothing about
 * other users' saves is revealed.
 *
 * The last lookup and the create run in one transaction holding an advisory
 * lock on the URL, so parallel adds of the same URL make one item. The page
 * is fetched and tagged before that, outside the lock.
 */
export async function addItemToCollection(
  actor: OperationActor,
  input: AddItemToCollectionInput,
): Promise<
  OperationResult<{
    success: true;
    alreadyExisted: boolean;
    item: PlacedItemView;
  }>
> {
  const collectionId = checkCollectionId("collectionId", input.collectionId);
  const url = checkUrl("url", input.url);
  await assertCanAccessCollection(actor, collectionId);

  const { rootId } = await resolveCollection(collectionId);
  // The member's role always applies; an API key's own grant narrows it.
  const member = await getActor(actor.userId, collectionId);
  if (
    !can(member, Action.ITEM_ADD) ||
    (actor.type === "api_key" && !can(actor, Action.ITEM_ADD, rootId))
  ) {
    throw forbidden(
      Action.ITEM_ADD,
      `You can't add items to collection ${collectionId}. Tell the user; an owner or admin of that collection can add it.`,
    );
  }
  const placement: ItemPlacement = { collectionId, rootId };

  const { item, alreadyExisted } =
    (await linkVisibleItem(db, actor, url, placement)) ??
    (await createOnce(actor, url, placement));

  const [view] = await placedItemViews(actor, [item]);
  return ok({ success: true as const, alreadyExisted, item: view });
}

/**
 * Links the item saved at `url` in a collection the actor can see into the
 * target, if there is one.
 */
async function linkVisibleItem(
  executor: Executor,
  actor: OperationActor,
  url: string,
  placement: ItemPlacement,
): Promise<{ item: Item; alreadyExisted: true } | undefined> {
  const existing = await visibleItemWithUrl(
    executor,
    actor,
    url,
    placement.collectionId,
  );
  if (!existing) return undefined;
  await executor.transaction((tx) =>
    collectionService.linkItem(tx, placement, existing.id),
  );
  return { item: existing, alreadyExisted: true };
}

/**
 * Creates the item, unless a parallel add of the same URL got there first;
 * then that item is linked instead.
 */
async function createOnce(
  actor: OperationActor,
  url: string,
  placement: ItemPlacement,
): Promise<{ item: Item; alreadyExisted: boolean }> {
  const content = await itemService.enrichUrl(url, {
    rootCollectionId: placement.rootId,
  });
  const lockKey = `item-url:${url}`;
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
    );
    const raced = await linkVisibleItem(tx, actor, url, placement);
    if (raced) return raced;
    const item = await itemService.insertItem(
      tx,
      actor.userId,
      url,
      content,
      placement,
    );
    return { item, alreadyExisted: false };
  });

  if (!result.alreadyExisted) {
    // Non-blocking vector indexing so agent/MCP item creation matches createItem().
    void vectorIndexService.indexItem(result.item.id);
  }

  return result;
}

/**
 * An item saved at `url` in a collection the actor can see, preferring one
 * already in `collectionId`, then the oldest.
 */
async function visibleItemWithUrl(
  executor: Executor,
  actor: OperationActor,
  url: string,
  collectionId: string,
): Promise<Item | undefined> {
  const inTarget = sql<boolean>`exists (
    select 1 from ${collectionItemsTable}
    where ${collectionItemsTable.itemId} = ${itemsTable.id}
      and ${collectionItemsTable.collectionId} = ${collectionId}
  )`;
  const [item] = await executor
    .select()
    .from(itemsTable)
    .where(and(eq(itemsTable.url, url), itemIsAccessible(actor)))
    .orderBy(desc(inTarget), asc(itemsTable.id))
    .limit(1);
  return item;
}
