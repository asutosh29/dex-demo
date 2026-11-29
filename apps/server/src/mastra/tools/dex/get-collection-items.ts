import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  getCollectionItems as getCollectionItemsOperation,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { actorFromContext } from "./actor";

export const getCollectionItems = createTool({
  id: getCollectionItemsTool.name,
  description: getCollectionItemsTool.description,
  inputSchema: getCollectionItemsTool.inputSchema,
  execute: async (input, context) =>
    payloadOf(
      await getCollectionItemsOperation(actorFromContext(context), input),
    ),
});
