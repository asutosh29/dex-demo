/**
 * Permissions an OAuth MCP connection can request. The connection portal shows
 * these as grid columns, and the MCP server registers a tool only when at least
 * one granted collection includes the matching scope.
 *
 * This lives outside `services/rbac` on purpose: roles and API-key permissions
 * are the app's RBAC, while these are the WorkOS MCP OAuth scopes. A scope
 * says what the client may do; the user's role still decides whether they may
 * do it at all.
 */
export const McpScope = {
  ITEMS_SEARCH: "items:search",
  ITEMS_READ: "items:read",
  COLLECTIONS_READ: "collections:read",
  ITEMS_WRITE: "items:write",
  COLLECTIONS_WRITE: "collections:write",
} as const;

export type McpScope = (typeof McpScope)[keyof typeof McpScope];

export const McpScopes = [
  {
    id: McpScope.ITEMS_SEARCH,
    label: "Search items",
    description: "Find items in this collection.",
  },
  {
    id: McpScope.ITEMS_READ,
    label: "Read item details",
    description: "See this collection's items and fetch items by ID.",
  },
  {
    id: McpScope.COLLECTIONS_READ,
    label: "Browse collections",
    description: "List this collection and its sub-collections.",
  },
  {
    id: McpScope.ITEMS_WRITE,
    label: "Add items",
    description: "Add or link items into this collection.",
  },
  {
    id: McpScope.COLLECTIONS_WRITE,
    label: "Create collections",
    description:
      "Create sub-collections under this collection. Also required to create new top-level collections from the connection.",
  },
] as const satisfies ReadonlyArray<{
  id: McpScope;
  label: string;
  description: string;
}>;

export function isMcpScope(value: string): value is McpScope {
  return McpScopes.some((scope) => scope.id === value);
}

/** Whether a scope lets the connection change data. */
export function isMcpWriteScope(scope: McpScope): boolean {
  return scope === McpScope.ITEMS_WRITE || scope === McpScope.COLLECTIONS_WRITE;
}
