import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  createCollection as createCollectionOperation,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { actorFromContext } from "./actor";

export const createCollection = createTool({
  id: createCollectionTool.name,
  description: createCollectionTool.description,
  inputSchema: createCollectionTool.inputSchema,
  execute: async (input, context) =>
    payloadOf(
      await createCollectionOperation(actorFromContext(context), input),
    ),
});
