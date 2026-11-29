import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { actorFromContext } from "./actor";

export const getCollectionItems = createTool({
  id: "get_collection_items",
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
  execute: async ({ collectionId, limit, cursor }, context) => {
    const { userId } = actorFromContext(context);

    try {
      const fetchLimit = limit || 25; // Default safe limit
      const collection = await collectionService.getCollection(
        collectionId,
        userId,
        fetchLimit,
        cursor,
      );

      return {
        success: true,
        pagination: collection.pagination,
        collection: {
          id: collection.id,
          title: collection.title,
          role: collection.role,
          resultCount: collection.items.length,
          items: collection.items.map((item) => ({
            id: item.id,
            title: item.title,
            url: item.url,
            tldr: item.tldr,
            tags: item.tags,
          })),
        },
      };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch collection items",
      };
    }
  },
});
