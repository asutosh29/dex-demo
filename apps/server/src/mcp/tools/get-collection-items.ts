import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getMcpContext } from "../context";
import { collectionService } from "~/services/collection.service";
import { collectionScope } from "~/services/dex/actor";

export function registerGetCollectionItems(server: McpServer) {
  server.registerTool(
    "get_collection_items",
    {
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
          .string()
          .uuid()
          .optional()
          .describe(
            "Pagination cursor returned from a previous call's nextCursor field. Do not provide on the first call.",
          ),
      }),
    },
    async ({ collectionId, limit, cursor }) => {
      const { actor } = getMcpContext();

      // Check collection-specific key scope before delegating to service
      const collections = collectionScope(actor);
      const scope = collections?.map((c) => c.id);

      if (scope && !scope.includes(collectionId)) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error:
                  "Permission denied: You don't have access to this collection",
                collectionId,
              }),
            },
          ],
          isError: true,
        };
      }

      try {
        const fetchLimit = limit || 25; // Default safe limit
        const collection = await collectionService.getCollection(
          collectionId,
          actor.userId,
          fetchLimit,
          cursor,
        );

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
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
              }),
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : "Failed to fetch collection items",
              }),
            },
          ],
          isError: true,
        };
      }
    },
  );
}
