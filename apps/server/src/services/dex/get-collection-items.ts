import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { denyOutsideScope, type OperationActor } from "./actor";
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
 * One page of a collection's items. Membership is checked by the collection
 * service. API keys are further limited to the root collections in their
 * scope, compared by id as given (so a sub-collection id is denied).
 */
export async function getCollectionItems(
  actor: OperationActor,
  { collectionId, limit, cursor }: GetCollectionItemsInput,
) {
  const denied = denyOutsideScope(
    actor,
    collectionId,
    "Permission denied: You don't have access to this collection",
  );
  if (denied) return denied;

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
