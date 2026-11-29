import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getMcpContext } from "../context";
import { itemService } from "~/services/item.service";
import { collectionScope } from "~/services/dex/actor";

export function registerGetItemsById(server: McpServer) {
  server.registerTool(
    "get_items_by_id",
    {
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
    },
    async ({ itemIds }) => {
      const { actor } = getMcpContext();
      const collections = collectionScope(actor);
      const scope = collections?.map((c) => c.id);

      try {
        const items = await itemService.getItemsByIds(
          actor.userId,
          itemIds,
          scope,
        );
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                success: true,
                resultCount: items.length,
                items: items.map((item) => ({
                  id: item.id,
                  title: item.title,
                  url: item.url,
                  tldr: item.tldr,
                  tags: item.tags,
                })),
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
                    : "Failed to fetch items by ID",
              }),
            },
          ],
          isError: true,
        };
      }
    },
  );
}
