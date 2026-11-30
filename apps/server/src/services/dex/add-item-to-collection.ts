import { z } from "zod";
import { resolveCollection } from "~/services/collection/resolve";
import { itemService } from "~/services/item.service";
import { Action, can, getActor } from "~/services/rbac";
import { assertCanAccessCollection } from "./access";
import type { OperationActor } from "./actor";
import { toolForbidden } from "./errors";
import { checkCollectionId, checkUrl } from "./input";
import { itemView } from "./item-view";
import { ok } from "./result";

export const addItemToCollectionTool = {
  name: "add_item_to_collection",
  description:
    "Add a single item to a specified collection if you have permission",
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
 * Saves `url` as a new item in the collection, which must be one the actor
 * can see (for an API key, under a root in its scope; sub-collections
 * inherit their root's grant) and where they may add items.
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

  const item = await itemService.createItem(actor.userId, {
    url,
    collectionId,
  });

  return ok({
    success: true,
    item: itemView(item),
  });
}
