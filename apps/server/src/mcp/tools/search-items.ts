import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchItems, searchItemsTool } from "~/services/dex/search-items";
import { getMcpContext } from "../context";
import { toMcpResult } from "./result";

export function registerSearchItems(server: McpServer) {
  server.registerTool(
    searchItemsTool.name,
    {
      description: searchItemsTool.description,
      inputSchema: searchItemsTool.inputSchema,
    },
    async (input) =>
      toMcpResult(await searchItems(getMcpContext().actor, input)),
  );
}
