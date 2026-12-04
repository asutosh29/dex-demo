import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  viewCollections,
  viewCollectionsTool,
} from "~/services/dex/view-collections";
import { getMcpContext } from "../context";
import { mcpRootFilter } from "../read-access";
import { McpReadScope } from "../scopes";
import { runMcpTool } from "./result";

export function registerViewCollections(server: McpServer) {
  server.registerTool(
    viewCollectionsTool.name,
    {
      description: viewCollectionsTool.description,
      inputSchema: viewCollectionsTool.inputSchema,
    },
    async () => {
      const actor = getMcpContext().actor;
      return runMcpTool(viewCollectionsTool.name, () =>
        viewCollections(
          actor,
          mcpRootFilter(actor, McpReadScope.COLLECTIONS_READ),
        ),
      );
    },
  );
}
