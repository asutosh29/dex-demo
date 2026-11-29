import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  addItemToCollection,
  addItemToCollectionTool,
} from "~/services/dex/add-item-to-collection";
import { getMcpContext } from "../context";
import { toMcpResult } from "./result";

export function registerAddItemToCollection(server: McpServer) {
  server.registerTool(
    addItemToCollectionTool.name,
    {
      description: addItemToCollectionTool.description,
      inputSchema: addItemToCollectionTool.inputSchema,
    },
    async (input) =>
      toMcpResult(await addItemToCollection(getMcpContext().actor, input)),
  );
}
