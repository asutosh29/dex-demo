import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  getItemsById as getItemsByIdOperation,
  getItemsByIdTool,
} from "~/services/dex/get-items-by-id";
import { actorFromContext } from "./actor";

export const getItemsById = createTool({
  id: getItemsByIdTool.name,
  description: getItemsByIdTool.description,
  inputSchema: getItemsByIdTool.inputSchema,
  execute: async (input, context) =>
    payloadOf(await getItemsByIdOperation(actorFromContext(context), input)),
});
