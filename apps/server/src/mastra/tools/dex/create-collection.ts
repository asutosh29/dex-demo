import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  createCollection as createCollectionOperation,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { actorFromContext } from "./actor";

const tool = createCollectionTool({
  description:
    "Create a new collection. You can also create a sub-collection by providing an optional parentId.",
  parentIdDescription:
    "Optional parent collection id. When provided, creates a sub-collection exactly one level deep under the specified parent collection.",
});

export const createCollection = createTool({
  id: tool.name,
  description: tool.description,
  inputSchema: tool.inputSchema,
  execute: async (input, context) =>
    payloadOf(
      await createCollectionOperation(actorFromContext(context), input),
    ),
});
