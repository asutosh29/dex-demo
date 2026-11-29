import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getMcpContext } from "../context";
import { itemService } from "~/services/item.service";
import { collectionScope } from "~/services/dex/actor";

export function registerSearchItems(server: McpServer) {
  server.registerTool(
    "search_items",
    {
      description:
        "Search through all your saved items using full-text search. Returns matching items with title, URL, and other metadata.",
      inputSchema: z.object({
        query: z.string().min(1).describe("Search query to find items"),
      }),
    },
    async ({ query }) => {
      const { actor } = getMcpContext();
      const collections = collectionScope(actor);
      const scope = collections?.map((c) => c.id);

      // Search items for this user, scoped to allowed collections
      const results = await itemService.searchItems(actor.userId, query, scope);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              query,
              resultCount: results.length,
              items: results.map((item) => ({
                id: item.id,
                title: item.title,
                url: item.url,
                tldr: item.tldr,
              })),
            }),
          },
        ],
      };
    },
  );
}
