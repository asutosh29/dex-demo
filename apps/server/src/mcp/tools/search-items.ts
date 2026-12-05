import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchItems, searchItemsTool } from "~/services/dex/search-items";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../scope-access";
import { McpScope } from "../scopes";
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
        searchItems(actor, input, mcpRootFilter(actor, McpScope.ITEMS_SEARCH)),
      );
    },
  );
}
