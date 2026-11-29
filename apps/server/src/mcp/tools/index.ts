import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerViewCollections } from "./view-collections";
import { registerAddItemToCollection } from "./add-item-to-collection";
import { registerSearchItems } from "./search-items";
import { registerCreateCollection } from "./create-collection";
import { registerGetCollectionItems } from "./get-collection-items";
import { registerGetItemsById } from "./get-items-by-id";

/**
 * Registers the Dex tools, one file per tool. Each is a thin adapter: it
 * passes the request's API-key actor to the shared operation in
 * `~/services/dex` and turns the result into an MCP tool result.
 */
export function registerDexTools(server: McpServer) {
  registerViewCollections(server);
  registerAddItemToCollection(server);
  registerSearchItems(server);
  registerCreateCollection(server);
  registerGetCollectionItems(server);
  registerGetItemsById(server);
}
