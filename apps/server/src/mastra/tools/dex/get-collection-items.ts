import { createTool } from "@mastra/core/tools";
import {
  getCollectionItems as getCollectionItemsOperation,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { runAgentTool } from "./run";

export const getCollectionItems = createTool({
  id: getCollectionItemsTool.name,
  description: getCollectionItemsTool.description,
  inputSchema: getCollectionItemsTool.inputSchema,
  execute: async (input, context) =>
    runAgentTool(getCollectionItemsTool.name, context, (actor) =>
      getCollectionItemsOperation(actor, input),
    ),
});
