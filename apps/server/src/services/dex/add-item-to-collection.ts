import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/db/client";
import { collectionItemsTable, itemsTable } from "~/db/schema";
import { resolveCollection } from "~/services/collection/resolve";
import { collectionService } from "~/services/collection.service";
import { itemService } from "~/services/item.service";
import { Action, can, getActor } from "~/services/rbac";
import { assertCanAccessCollection, itemIsAccessible } from "./access";
import type { OperationActor } from "./actor";
import { toolForbidden } from "./errors";
import { checkCollectionId, checkUrl } from "./input";
import { placedItemViews } from "./item-view";
import { ok } from "./result";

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

/**
 * Saves `url` into the collection, which must be one the actor can see (for
 * an API key, under a root in its scope; sub-collections inherit their
 * root's grant) and where they may add items. An item with the same URL in
 * a collection the actor can see is linked in rather than created again; a
 * match only in collections they can't see is ignored, so nothing about
 * other users' saves is revealed.
 */
export async function addItemToCollection(
  actor: OperationActor,
  input: AddItemToCollectionInput,
) {
  const collectionId = checkCollectionId("collectionId", input.collectionId);
  const url = checkUrl("url", input.url);
  await assertCanAccessCollection(actor, collectionId);

  const { rootId } = await resolveCollection(collectionId);
  const rbacActor =
    actor.type === "api_key"
      ? actor
      : await getActor(actor.userId, collectionId);
  if (!can(rbacActor, Action.ITEM_ADD, rootId)) {
    throw toolForbidden(
      Action.ITEM_ADD,
      `You can't add items to collection ${collectionId}. Tell the user; an owner or admin of that collection can add it.`,
    );
  }

  const existing = await visibleItemWithUrl(actor, url, collectionId);
  if (existing) {
    await collectionService.addItemToCollection(
      collectionId,
      existing.id,
      actor.userId,
    );
  }
  const item =
    existing ??
    (await itemService.createItem(actor.userId, { url, collectionId }));

  const [view] = await placedItemViews(actor, [item]);
  return ok({
    success: true,
    alreadyExisted: existing !== undefined,
    item: view,
  });
}

/**
 * An item saved at `url` in a collection the actor can see, preferring one
 * already in `collectionId`, then the oldest.
 */
async function visibleItemWithUrl(
  actor: OperationActor,
  url: string,
  collectionId: string,
) {
  const inTarget = sql<boolean>`exists (
    select 1 from ${collectionItemsTable}
    where ${collectionItemsTable.itemId} = ${itemsTable.id}
      and ${collectionItemsTable.collectionId} = ${collectionId}
  )`;
  const [item] = await db
    .select()
    .from(itemsTable)
    .where(and(eq(itemsTable.url, url), itemIsAccessible(actor)))
    .orderBy(desc(inTarget), asc(itemsTable.id))
    .limit(1);
  return item;
}
