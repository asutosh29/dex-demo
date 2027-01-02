import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  createCollection,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../scope-access";
import { McpScope } from "../scopes";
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
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: tool.inputSchema,
    },
    async (input) => {
      const { actor } = getMcpContext();
      return runMcpTool(tool.name, () =>
        createCollection(
          actor,
          input,
          mcpRootFilter(actor, McpScope.COLLECTIONS_WRITE),
        ),
      );
    },
  );
}
