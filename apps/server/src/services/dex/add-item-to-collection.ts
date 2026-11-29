import { z } from "zod";
import { resolveCollection } from "~/services/collection/resolve";
import { itemService } from "~/services/item.service";
import { Action, can } from "~/services/rbac";
import { denyOutsideScope, type OperationActor } from "./actor";
import { itemView } from "./item-view";
import { fail, ok } from "./result";

export const addItemToCollectionTool = {
  name: "add_item_to_collection",
  description:
    "Add a single item to a specified collection if you have permission",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe("ID of the collection to add the item to"),
    url: z.string().describe("URL of the item to add"),
  }),
};

export type AddItemToCollectionInput = z.infer<
  typeof addItemToCollectionTool.inputSchema
>;

/**
 * Saves `url` as a new item in the collection. The item service checks the
 * user's role (`item:add`). API keys must also have the collection's root in
 * their scope; sub-collections inherit their root's grant.
 */
export async function addItemToCollection(
  actor: OperationActor,
  { collectionId, url }: AddItemToCollectionInput,
) {
  if (actor.type === "api_key") {
    const { rootId } = await resolveCollection(collectionId);
    const denied = denyOutsideScope(
      actor,
      rootId,
      "Permission denied: You don't have access to this collection",
      { collectionId },
    );
    if (denied) return denied;
    if (!can(actor, Action.ITEM_ADD, rootId)) {
      return fail(
        "Permission denied: You don't have access to this collection",
        { collectionId },
      );
    }
  }

  const item = await itemService.createItem(actor.userId, {
    url,
    collectionId,
  });

  if (!item) {
    return fail("Failed to add item to collection", { url });
  }

  return ok({
    success: true,
    item: itemView(item),
  });
}
