import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  addItemToCollection,
  addItemToCollectionTool,
} from "~/services/dex/add-item-to-collection";
import { getMcpApiKeyActor } from "../context";
import { runMcpTool } from "./result";

export function registerAddItemToCollection(server: McpServer) {
  server.registerTool(
    addItemToCollectionTool.name,
    {
      description: addItemToCollectionTool.description,
      inputSchema: addItemToCollectionTool.inputSchema,
    },
    async (input) =>
      runMcpTool(addItemToCollectionTool.name, () =>
        addItemToCollection(getMcpApiKeyActor(), input),
      ),
  );
}
