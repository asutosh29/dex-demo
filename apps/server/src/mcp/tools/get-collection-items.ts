import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getCollectionItems,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { getMcpApiKeyActor } from "../context";
import { runMcpTool } from "./result";

export function registerGetCollectionItems(server: McpServer) {
  server.registerTool(
    getCollectionItemsTool.name,
    {
      description: getCollectionItemsTool.description,
      inputSchema: getCollectionItemsTool.inputSchema,
    },
    async (input) =>
      runMcpTool(getCollectionItemsTool.name, () =>
        getCollectionItems(getMcpApiKeyActor(), input),
      ),
  );
}
