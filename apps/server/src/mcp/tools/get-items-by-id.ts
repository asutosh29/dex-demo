import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getItemsById, getItemsByIdTool } from "~/services/dex/get-items-by-id";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../read-access";
import { McpReadScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerGetItemsById(server: McpServer) {
  server.registerTool(
    getItemsByIdTool.name,
    {
      description: getItemsByIdTool.description,
      annotations: { readOnlyHint: true },
      inputSchema: getItemsByIdTool.inputSchema,
    },
    async (input) => {
      const actor = getMcpContext().actor;
      return runMcpTool(getItemsByIdTool.name, () =>
        getItemsById(
          actor,
          input,
          mcpRootFilter(actor, McpReadScope.ITEMS_READ),
        ),
      );
    },
  );
}
