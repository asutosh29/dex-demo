import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  searchItems as searchItemsOperation,
  searchItemsTool,
} from "~/services/dex/search-items";
import { actorFromContext } from "./actor";

export const searchItems = createTool({
  id: searchItemsTool.name,
  description: searchItemsTool.description,
  inputSchema: searchItemsTool.inputSchema,
  execute: async (input, context) =>
    payloadOf(await searchItemsOperation(actorFromContext(context), input)),
});
