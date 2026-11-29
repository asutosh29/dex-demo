import { z } from "zod";
import { itemService } from "~/services/item.service";
import { collectionScopeIds, type OperationActor } from "./actor";
import { fail, ok } from "./result";

export const getItemsByIdTool = {
  name: "get_items_by_id",
  description:
    "Retrieve specific items by their IDs. Only specify IDs you are absolutely sure of. If you need to find IDs, use other available tools.",
  inputSchema: z.object({
    itemIds: z
      .array(z.string())
      .min(1)
      .max(5)
      .describe(
        "List of item IDs to retrieve. Only provide valid IDs that you have obtained from other tools. Minimum 1 and Maximum 5",
      ),
  }),
};

export type GetItemsByIdInput = z.infer<typeof getItemsByIdTool.inputSchema>;

/**
 * The requested items the actor can reach through their collections, limited
 * to an API key's scope. Known gap, kept on purpose until phase 4: items that
 * live only in a sub-collection are not found.
 */
export async function getItemsById(
  actor: OperationActor,
  { itemIds }: GetItemsByIdInput,
) {
  try {
    const items = await itemService.getItemsByIds(
      actor.userId,
      itemIds,
      collectionScopeIds(actor),
    );
    return ok({
      success: true,
      resultCount: items.length,
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        url: item.url,
        tldr: item.tldr,
        tags: item.tags,
      })),
    });
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to fetch items by ID",
    );
  }
}
