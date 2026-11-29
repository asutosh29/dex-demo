import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  createCollection,
  createCollectionTool,
} from "~/services/dex/create-collection";
import { getMcpContext } from "../context";
import { toMcpResult } from "./result";

export function registerCreateCollection(server: McpServer) {
  server.registerTool(
    createCollectionTool.name,
    {
      description: createCollectionTool.description,
      inputSchema: createCollectionTool.inputSchema,
    },
    async (input) =>
      toMcpResult(await createCollection(getMcpContext().actor, input)),
  );
}
