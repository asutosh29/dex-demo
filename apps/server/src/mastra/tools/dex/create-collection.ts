import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { actorFromContext } from "./actor";

export const createCollection = createTool({
  id: "create_collection",
  description:
    "Create a new collection. You can also create a sub-collection by providing an optional parentId.",
  inputSchema: z.object({
    title: z.string().min(1).describe("Title of the new collection"),
    parentId: z
      .string()
      .optional()
      .describe(
        "Optional parent collection id. When provided, creates a sub-collection exactly one level deep under the specified parent collection.",
      ),
  }),
  execute: async ({ title, parentId }, context) => {
    const { userId } = actorFromContext(context);
    const collection = await collectionService.createCollection(
      userId,
      title,
      parentId,
    );

    return {
      success: true,
      collection: {
        id: collection.id,
        title: collection.title,
        parentId: collection.parentId,
      },
    };
  },
});
