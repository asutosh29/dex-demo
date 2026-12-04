import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  addItemToCollection,
  addItemToCollectionTool,
} from "~/services/dex/add-item-to-collection";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../scope-access";
import { McpScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerAddItemToCollection(server: McpServer) {
  server.registerTool(
    addItemToCollectionTool.name,
    {
      description: addItemToCollectionTool.description,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
      inputSchema: addItemToCollectionTool.inputSchema,
    },
    async (input) => {
      const { actor } = getMcpContext();
      const writeRoots = mcpRootFilter(actor, McpScope.ITEMS_WRITE);
      const sourceRoots = writeRoots && [
        ...writeRoots,
        ...(mcpRootFilter(actor, McpScope.ITEMS_READ) ?? []),
      ];
      return runMcpTool(addItemToCollectionTool.name, () =>
        addItemToCollection(actor, input, writeRoots, sourceRoots),
      );
    },
  );
}
