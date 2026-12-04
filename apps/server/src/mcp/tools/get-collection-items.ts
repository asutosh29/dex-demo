import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getCollectionItems,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../read-access";
import { McpReadScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerGetCollectionItems(server: McpServer) {
  server.registerTool(
    getCollectionItemsTool.name,
    {
      description: getCollectionItemsTool.description,
      inputSchema: getCollectionItemsTool.inputSchema,
    },
    async (input) => {
      const actor = getMcpContext().actor;
      return runMcpTool(getCollectionItemsTool.name, () =>
        getCollectionItems(
          actor,
          input,
          mcpRootFilter(actor, McpReadScope.ITEMS_READ),
        ),
      );
    },
  );
}
