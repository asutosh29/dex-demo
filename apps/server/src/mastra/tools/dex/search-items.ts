import { createTool } from "@mastra/core/tools";
import {
  searchItems as searchItemsOperation,
  searchItemsTool,
} from "~/services/dex/search-items";
import { runAgentTool } from "./run";

export const searchItems = createTool({
  id: searchItemsTool.name,
  description: searchItemsTool.description,
  inputSchema: searchItemsTool.inputSchema,
  execute: async (input, context) =>
    runAgentTool(searchItemsTool.name, context, (actor) =>
      searchItemsOperation(actor, input),
    ),
});
