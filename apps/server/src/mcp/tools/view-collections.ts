import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  viewCollections,
  viewCollectionsTool,
} from "~/services/dex/view-collections";
import { getMcpApiKeyActor } from "../context";
import { runMcpTool } from "./result";

export function registerViewCollections(server: McpServer) {
  server.registerTool(
    viewCollectionsTool.name,
    {
      description: viewCollectionsTool.description,
      inputSchema: viewCollectionsTool.inputSchema,
    },
    async () =>
      runMcpTool(viewCollectionsTool.name, () =>
        viewCollections(getMcpApiKeyActor()),
      ),
  );
}
