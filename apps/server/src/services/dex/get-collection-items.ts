import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { assertCanAccessCollection } from "./access";
import type { OperationActor } from "./actor";
import { checkBounds, checkCollectionId } from "./input";
import { itemView } from "./item-view";
import { ok } from "./result";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

export const getCollectionItemsTool = {
  name: "get_collection_items",
  description:
    "Get items present within a specific collection using safe pagination",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe(
        "ID of the collection to fetch items from, as returned by view_collections",
      ),
    limit: z
      .number()
      .optional()
      .describe(
        `Number of items to fetch: a whole number from 1 to ${MAX_LIMIT}. Recommended: 10-25.`,
      ),
    cursor: z
      .uuid()
      .optional()
      .describe(
        "Pagination cursor returned from a previous call's nextCursor field. Do not provide on the first call.",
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
 */
export async function getCollectionItems(
  actor: OperationActor,
  input: GetCollectionItemsInput,
) {
  const collectionId = checkCollectionId("collectionId", input.collectionId);
  const limit = checkBounds("limit", input.limit, 1, MAX_LIMIT);
  await assertCanAccessCollection(actor, collectionId);

  const collection = await collectionService.getCollection(
    collectionId,
    actor.userId,
    limit ?? DEFAULT_LIMIT,
    input.cursor,
  );

  return ok({
    success: true,
    pagination: collection.pagination,
    collection: {
      id: collection.id,
      title: collection.title,
      role: collection.role,
      resultCount: collection.items.length,
      items: collection.items.map(itemView),
    },
  });
}
