import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  addItemToCollection as addItemToCollectionOperation,
  addItemToCollectionTool,
} from "~/services/dex/add-item-to-collection";
import { actorFromContext } from "./actor";

export const addItemToCollection = createTool({
  id: addItemToCollectionTool.name,
  description: addItemToCollectionTool.description,
  inputSchema: addItemToCollectionTool.inputSchema,
  execute: async (input, context) =>
    payloadOf(
      await addItemToCollectionOperation(actorFromContext(context), input),
    ),
});
