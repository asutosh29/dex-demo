import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchItems, searchItemsTool } from "~/services/dex/search-items";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../read-access";
import { McpReadScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerSearchItems(server: McpServer) {
  server.registerTool(
    searchItemsTool.name,
    {
      description: searchItemsTool.description,
      annotations: { readOnlyHint: true },
      inputSchema: searchItemsTool.inputSchema,
    },
    async (input) => {
      const actor = getMcpContext().actor;
      return runMcpTool(searchItemsTool.name, () =>
        searchItems(
          actor,
          input,
          mcpRootFilter(actor, McpReadScope.ITEMS_SEARCH),
        ),
      );
    },
  );
}
