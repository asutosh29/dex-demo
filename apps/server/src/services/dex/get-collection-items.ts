import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { canAccessCollection } from "./access";
import type { OperationActor } from "./actor";
import { itemView } from "./item-view";
import { fail, ok } from "./result";

export const getCollectionItemsTool = {
  name: "get_collection_items",
  description:
    "Get items present within a specific collection using safe pagination",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe("ID of the collection to fetch items from"),
    limit: z
      .number()
      .min(1)
      .max(50)
      .optional()
      .describe(
        "Number of items to fetch. Min: 1, Max: 50. Recommended: 10-25.",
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

const DEFAULT_LIMIT = 25;

/**
 * One page of a collection's items. The collection, a root or a
 * sub-collection, must be one the actor can see: its root is one they're a
 * member of and, for an API key, in the key's scope.
 */
export async function getCollectionItems(
  actor: OperationActor,
  { collectionId, limit, cursor }: GetCollectionItemsInput,
) {
  if (!(await canAccessCollection(actor, collectionId))) {
    return actor.type === "api_key"
      ? fail("Permission denied: You don't have access to this collection", {
          collectionId,
        })
      : fail("Collection not found or access denied");
  }

  try {
    const collection = await collectionService.getCollection(
      collectionId,
      actor.userId,
      limit || DEFAULT_LIMIT,
      cursor,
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
  } catch (error) {
    return fail(
      error instanceof Error
        ? error.message
        : "Failed to fetch collection items",
    );
  }
}
