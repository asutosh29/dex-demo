import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { itemService } from "~/services/item.service";
import { actorFromContext } from "./actor";

export const searchItems = createTool({
  id: "search_items",
  description:
    "Search through all your saved items using full-text search. Returns matching items with title, URL, and other metadata.",
  inputSchema: z.object({
    query: z.string().min(1).describe("Search query to find items"),
  }),
  execute: async ({ query }, context) => {
    const { userId } = actorFromContext(context);

    // Search items for this user
    const results = await itemService.searchItems(userId, query);

    return {
      query,
      resultCount: results.length,
      items: results.map((item) => ({
        id: item.id,
        title: item.title,
        url: item.url,
        tldr: item.tldr,
      })),
    };
  },
});
