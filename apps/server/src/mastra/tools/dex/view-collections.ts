import { createTool } from "@mastra/core/tools";
import {
  viewCollections as viewCollectionsOperation,
  viewCollectionsTool,
} from "~/services/dex/view-collections";
import { runAgentTool } from "./run";

export const viewCollections = createTool({
  id: viewCollectionsTool.name,
  description: viewCollectionsTool.description,
  inputSchema: viewCollectionsTool.inputSchema,
  execute: async (_input, context) =>
    runAgentTool(viewCollectionsTool.name, context, (actor) =>
      viewCollectionsOperation(actor),
    ),
});
