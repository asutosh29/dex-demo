import { createTool } from "@mastra/core/tools";
import {
  getItemsById as getItemsByIdOperation,
  getItemsByIdTool,
} from "~/services/dex/get-items-by-id";
import { runAgentTool } from "./run";

export const getItemsById = createTool({
  id: getItemsByIdTool.name,
  description: getItemsByIdTool.description,
  inputSchema: getItemsByIdTool.inputSchema,
  execute: async (input, context) =>
    runAgentTool(getItemsByIdTool.name, context, (actor) =>
      getItemsByIdOperation(actor, input),
    ),
});
