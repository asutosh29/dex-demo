import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getMcpContext } from "../context";
import { collectionService } from "~/services/collection.service";

export function registerCreateCollection(server: McpServer) {
  server.registerTool(
    "create_collection",
    {
      description:
        "Create a new collection. Pass parentId to create a sub-collection under an existing root (one level of nesting only).",
      inputSchema: z.object({
        title: z.string().min(1).describe("Title of the new collection"),
        parentId: z
          .string()
          .optional()
          .describe(
            "Optional parent collection id. When provided, creates a sub-collection.",
          ),
      }),
    },
    async ({ title, parentId }) => {
      const { actor } = getMcpContext();

      if (actor.mode !== "full_access") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error:
                  "Permission denied: You don't have permission to create collections",
              }),
            },
          ],
          isError: true,
        };
      }

      if (parentId) {
        const hasParent = actor.userCollections?.some(
          (uc) => uc.id === parentId,
        );
        if (!hasParent) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error:
                    "Permission denied: You don't have access to the parent collection",
                  parentId,
                }),
              },
            ],
            isError: true,
          };
        }
      }

      const collection = await collectionService.createCollection(
        actor.userId,
        title,
        parentId,
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              success: true,
              collection: {
                id: collection.id,
                title: collection.title,
                parentId: collection.parentId,
              },
            }),
          },
        ],
      };
    },
  );
}
