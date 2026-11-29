import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getMcpContext } from "../context";
import { itemService } from "~/services/item.service";
import { resolveCollection } from "~/services/collection/resolve";

export function registerAddItemToCollection(server: McpServer) {
  server.registerTool(
    "add_item_to_collection",
    {
      description:
        "Add a single item to a specified collection if you have permission",
      inputSchema: z.object({
        collectionId: z
          .string()
          .describe("ID of the collection to add the item to"),
        url: z.string().describe("URL of the item to add"),
      }),
    },
    async ({ collectionId, url }) => {
      const { actor } = getMcpContext();

      // Sub-collections inherit their parent's grant — resolve to root first.
      const { rootId } = await resolveCollection(collectionId);
      const hasAccess =
        (actor.mode === "full_access" &&
          actor.userCollections?.some((uc) => uc.id === rootId)) ||
        (actor.mode === "collection_specific" &&
          actor.grantedCollections?.some((gc) => gc.id === rootId));

      if (!hasAccess) {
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

      // Add item to collection
      const item = await itemService.createItem(actor.userId, {
        url,
        collectionId,
      });

      if (!item) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: "Failed to add item to collection",
                url,
              }),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              success: true,
              item: {
                id: item.id,
                title: item.title,
                url: item.url,
                tldr: item.tldr,
                tags: item.tags,
              },
            }),
          },
        ],
      };
    },
  );
}
