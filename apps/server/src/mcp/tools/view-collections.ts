import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  viewCollections,
  viewCollectionsTool,
} from "~/services/dex/view-collections";
import { getMcpContext } from "../context";
import { toMcpResult } from "./result";

export function registerViewCollections(server: McpServer) {
  server.registerTool(
    viewCollectionsTool.name,
    {
      description: viewCollectionsTool.description,
      inputSchema: viewCollectionsTool.inputSchema,
    },
    async () => toMcpResult(await viewCollections(getMcpContext().actor)),
  );
}
