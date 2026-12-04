import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getItemsById, getItemsByIdTool } from "~/services/dex/get-items-by-id";
import { getMcpContext } from "../context";
import { runMcpTool } from "./result";

export function registerGetItemsById(server: McpServer) {
  server.registerTool(
    getItemsByIdTool.name,
    {
      description: getItemsByIdTool.description,
      annotations: { readOnlyHint: true },
      inputSchema: getItemsByIdTool.inputSchema,
    },
    async (input) =>
      runMcpTool(getItemsByIdTool.name, () =>
        getItemsById(getMcpContext().actor, input),
      ),
  );
}
