import { createTool } from "@mastra/core/tools";
import {
  createCollection as createCollectionOperation,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { runAgentTool } from "./run";

const tool = createCollectionTool({
  description:
    "Create a new collection. You can also create a sub-collection by providing an optional parentId.",
  parentIdDescription:
    "Optional parent collection id. When provided, creates a sub-collection exactly one level deep under the specified parent collection. Pass null (or omit it) for a root collection.",
});

export const createCollection = createTool({
  id: tool.name,
  description: tool.description,
  inputSchema: tool.inputSchema,
  // Keep the schema as written: Mastra's OpenAI/Groq compat layer would make
  // the optional params required, and Groq rejects calls that omit them.
  strict: false,
  execute: async (input, context) =>
    runAgentTool(tool.name, context, (actor) =>
      createCollectionOperation(actor, input),
    ),
});
