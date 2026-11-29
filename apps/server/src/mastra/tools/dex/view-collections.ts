import { createTool } from "@mastra/core/tools";
import { payloadOf } from "~/services/dex/result";
import {
  viewCollections as viewCollectionsOperation,
  viewCollectionsTool,
} from "~/services/dex/view-collections";
import { actorFromContext } from "./actor";

export const viewCollections = createTool({
  id: viewCollectionsTool.name,
  description: viewCollectionsTool.description,
  inputSchema: viewCollectionsTool.inputSchema,
  execute: async (_input, context) =>
    payloadOf(await viewCollectionsOperation(actorFromContext(context))),
});
