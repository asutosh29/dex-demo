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
  // Keep the schema as written: Mastra's OpenAI/Groq compat layer would make
  // the optional params required, and Groq rejects calls that omit them.
  strict: false,
  execute: async (input, context) =>
    runAgentTool(getCollectionItemsTool.name, context, (actor) =>
      getCollectionItemsOperation(actor, input),
    ),
});
