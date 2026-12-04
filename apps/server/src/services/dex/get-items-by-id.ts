import { z } from "zod";
import { and, inArray } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { itemIsAccessible } from "./access";
import type { ReadOperationActor } from "./actor";
import { checkItemIds, MAX_IDS_PER_CALL } from "./input";
import { placedItemViews, type PlacedItemView } from "./item-view";
import { ok, type OperationResult } from "./result";

export const getItemsByIdTool = {
  name: "get_items_by_id",
  description:
    "Retrieve specific items by their IDs. Only specify IDs you are absolutely sure of. If you need to find IDs, use other available tools.",
  inputSchema: z.object({
    itemIds: z
      .array(z.string())
      .describe(
        `List of item IDs to retrieve: 1 to ${MAX_IDS_PER_CALL} IDs obtained from other tools. Duplicates are ignored.`,
      ),
  }),
};

export type GetItemsByIdInput = z.infer<typeof getItemsByIdTool.inputSchema>;

/**
 * The requested items the actor can see (those in a root they're a member
 * of or one of its sub-collections, limited to the actor's collection scope),
 * in the order asked for, each with its `placements`. Missing or inaccessible
 * IDs are listed in `notFound`.
 */
export async function getItemsById(
  actor: ReadOperationActor,
  input: GetItemsByIdInput,
  rootFilter?: string[],
): Promise<
  OperationResult<{
    success: true;
    resultCount: number;
    items: PlacedItemView[];
    notFound: string[];
  }>
> {
  const itemIds = checkItemIds("itemIds", input.itemIds);
  const items = await db
    .select()
    .from(itemsTable)
    .where(
      and(inArray(itemsTable.id, itemIds), itemIsAccessible(actor, rootFilter)),
    );
  const found = new Map(items.map((item) => [item.id, item]));
  const ordered = itemIds.flatMap((id) => found.get(id) ?? []);
  return ok({
    success: true as const,
    resultCount: ordered.length,
    items: await placedItemViews(actor, ordered, rootFilter),
    notFound: itemIds.filter((id) => !found.has(id)),
  });
}
