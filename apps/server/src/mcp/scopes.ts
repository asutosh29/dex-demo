/**
 * Read-only permissions an OAuth MCP connection can request. The connection
 * portal shows these as grid columns, and the MCP server registers a tool only
 * when at least one granted collection includes the matching scope.
 *
 * This lives outside `services/rbac` on purpose: roles and API-key permissions
 * are the app's RBAC, while these are the WorkOS MCP pilot's read scopes.
 */
export const McpReadScope = {
  ITEMS_SEARCH: "items:search",
  ITEMS_READ: "items:read",
  COLLECTIONS_READ: "collections:read",
} as const;

export type McpReadScope = (typeof McpReadScope)[keyof typeof McpReadScope];

export const McpReadScopes = [
  {
    id: McpReadScope.ITEMS_SEARCH,
    label: "Search items",
    description: "Find items in this collection.",
  },
  {
    id: McpReadScope.ITEMS_READ,
    label: "Read item details",
    description: "See this collection's items and fetch items by ID.",
  },
  {
    id: McpReadScope.COLLECTIONS_READ,
    label: "Browse collections",
    description: "List this collection and its sub-collections.",
  },
] as const satisfies ReadonlyArray<{
  id: McpReadScope;
  label: string;
  description: string;
}>;

export function isMcpReadScope(value: string): value is McpReadScope {
  return McpReadScopes.some((scope) => scope.id === value);
}
