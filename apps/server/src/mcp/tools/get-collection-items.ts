import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getCollectionItems,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../scope-access";
import { McpScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerGetCollectionItems(server: McpServer) {
  server.registerTool(
    getCollectionItemsTool.name,
    {
      description: getCollectionItemsTool.description,
      annotations: { readOnlyHint: true },
      inputSchema: getCollectionItemsTool.inputSchema,
    },
    async (input) => {
      const actor = getMcpContext().actor;
      return runMcpTool(getCollectionItemsTool.name, () =>
        getCollectionItems(
          actor,
          input,
          mcpRootFilter(actor, McpScope.ITEMS_READ),
        ),
      );
    },
  );
}
