import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getCollectionItems,
  getCollectionItemsTool,
} from "~/services/dex/get-collection-items";
import { getMcpContext } from "../context";
import { toMcpResult } from "./result";

export function registerGetCollectionItems(server: McpServer) {
  server.registerTool(
    getCollectionItemsTool.name,
    {
      description: getCollectionItemsTool.description,
      inputSchema: getCollectionItemsTool.inputSchema,
    },
    async (input) =>
      toMcpResult(await getCollectionItems(getMcpContext().actor, input)),
  );
}
