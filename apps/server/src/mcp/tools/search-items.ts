import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchItems, searchItemsTool } from "~/services/dex/search-items";
import { getMcpContext } from "../context";
import { runMcpTool } from "./result";

export function registerSearchItems(server: McpServer) {
  server.registerTool(
    searchItemsTool.name,
    {
      description: searchItemsTool.description,
      annotations: { readOnlyHint: true },
      inputSchema: searchItemsTool.inputSchema,
    },
    async (input) =>
      runMcpTool(searchItemsTool.name, () =>
        searchItems(getMcpContext().actor, input),
      ),
  );
}
