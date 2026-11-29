import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { itemService } from "~/services/item.service";
import { actorFromContext } from "./actor";

export const addItemToCollection = createTool({
  id: "add_item_to_collection",
  description:
    "Add a single item to a specified collection if you have permission",
  inputSchema: z.object({
    collectionId: z
      .string()
      .describe("ID of the collection to add the item to"),
    url: z.string().describe("URL of the item to add"),
  }),
  execute: async ({ collectionId, url }, context) => {
    const { userId } = actorFromContext(context);

    // Add item to collection
    const item = await itemService.createItem(userId, {
      url,
      collectionId,
    });

    if (!item) {
      return {
        error: "Failed to add item to collection",
        url,
      };
    }

    return {
      success: true,
      item: {
        id: item.id,
        title: item.title,
        url: item.url,
        tldr: item.tldr,
        tags: item.tags,
      },
    };
  },
});
