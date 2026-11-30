import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  createCollection,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { getMcpContext } from "../context";
import { runMcpTool } from "./result";

const tool = createCollectionTool({
  description:
    "Create a new collection. Pass parentId to create a sub-collection under an existing root (one level of nesting only).",
  parentIdDescription:
    "Optional parent collection id. When provided, creates a sub-collection.",
});

export function registerCreateCollection(server: McpServer) {
  server.registerTool(
    tool.name,
    {
      description: tool.description,
      inputSchema: tool.inputSchema,
    },
    async (input) =>
      runMcpTool(tool.name, () =>
        createCollection(getMcpContext().actor, input),
      ),
  );
}
