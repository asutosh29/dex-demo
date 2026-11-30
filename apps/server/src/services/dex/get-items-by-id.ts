import { z } from "zod";
import { and, inArray } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { itemIsAccessible } from "./access";
import type { OperationActor } from "./actor";
import { placedItemViews } from "./item-view";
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
 * The requested items the actor can see (those in a root they're a member
 * of or one of its sub-collections, limited to an API key's scope), in the
 * order asked for, each with its `placements`. IDs it can't return, missing
 * or not visible alike, are listed in `notFound`.
 */
export async function getItemsById(
  actor: OperationActor,
  { itemIds }: GetItemsByIdInput,
) {
  try {
    const items = await db
      .select()
      .from(itemsTable)
      .where(and(inArray(itemsTable.id, itemIds), itemIsAccessible(actor)));
    const found = new Map(items.map((item) => [item.id, item]));
    const requested = [...new Set(itemIds)];
    const ordered = requested.flatMap((id) => found.get(id) ?? []);
    return ok({
      success: true,
      resultCount: ordered.length,
      items: await placedItemViews(actor, ordered),
      notFound: requested.filter((id) => !found.has(id)),
    });
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to fetch items by ID",
    );
  }
}
