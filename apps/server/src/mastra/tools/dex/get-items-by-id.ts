import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { itemService } from "~/services/item.service";
import { actorFromContext } from "./actor";

export const getItemsById = createTool({
  id: "get_items_by_id",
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
  execute: async ({ itemIds }, context) => {
    const { userId } = actorFromContext(context);

    try {
      const items = await itemService.getItemsByIds(userId, itemIds);
      return {
        success: true,
        resultCount: items.length,
        items: items.map((item) => ({
          id: item.id,
          title: item.title,
          url: item.url,
          tldr: item.tldr,
          tags: item.tags,
        })),
      };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch items by ID",
      };
    }
  },
});
