# API Documentation

DEX provides a type-safe API built with tRPC for client-server communication. This guide covers selected Dex tRPC procedures and the MCP tool contracts.

---

## Overview

**Base URL:** `{BACKEND_URL}/api/trpc`

**Protocol:** tRPC (Type-safe Remote Procedure Call)

**Authentication:** Protected tRPC procedures require a Better Auth session cookie.

**Content Type:** `application/json`

The documented return shapes use server-side types. Dates are serialized as strings in JSON responses.

---

## Authentication

### Session-Based Authentication

DEX uses Better Auth for session-based authentication:

**Endpoints:**

- `POST /api/auth/sign-in/social` with `{"provider":"google"}` - Initiate Google OAuth flow
- `POST /api/auth/sign-out` - Sign out and destroy session
- `GET /api/auth/get-session` - Get current user session

**Flow:**

1. User clicks "Sign in with Google"
2. Redirected to Google OAuth consent screen
3. Google redirects back with authorization code
4. Backend exchanges code for tokens and creates session
5. Session cookie stored in browser
6. The browser sends the session cookie with credentialed API requests

### API Key Authentication

MCP clients can send a Dex API key to `/mcp` in the `X-API-Key` header. The [WorkOS MCP OAuth](#workos-mcp-oauth) flow also accepts WorkOS bearer tokens when enabled.

**Header Format:**

```
X-API-Key: YOUR_DEX_API_KEY
```

**Creating API Keys:**

Use the tRPC `apiKeys.create` mutation or the web interface.

**API Key Modes:**

1. **Full Access Mode**
   - Access to all user collections
   - Can create new collections
   - Ideal for personal automation

2. **Collection-Specific Mode**
   - Access limited to specified collections
   - Cannot create new collections
   - Ideal for third-party integrations

---

## tRPC Routers

### Items Router (`items.*`)

Manage bookmarks and notes.

#### `items.create`

Create a new item.

**Type:** `mutation`

**Input:**

```typescript
{
  url: string;          // URL to save
  collectionId?: string; // Optional: add to collection immediately
}
```

**Returns:**

```typescript
{
  id: string;
  url: string;
  title: string;
  tldr: string | null;
  tags: string[];
  favicon: string | null;
  image: string | null;
  creatorId: string;
  createdAt: Date;
  updatedAt: Date;
}
```

**Example:**

```typescript
const item = await trpc.items.create.mutate({
  url: "https://example.com/article",
  collectionId: "col_123",
});
```

---

#### `items.update`

Update an existing item.

**Type:** `mutation`

**Input:**

```typescript
{
  id: string;
  title?: string;
  tldr?: string;
  tags?: string[];
}
```

**Returns:** Updated item object

---

#### `items.search`

Full-text search across all items.

**Type:** `query`

**Input:**

```typescript
{
  query: string; // Search query
}
```

**Returns:** Array of matching items with relevance ranking

**Example:**

```typescript
const results = await trpc.items.search.useQuery({
  query: "javascript tutorial",
});
```

---

#### `items.getRecents`

Get recently created items.

**Type:** `query`

**Input:**

```typescript
{
  limit?: number; // Default: 5
}
```

**Returns:** Array of items, sorted by creation date (newest first)

---

#### `items.checkItemExists`

Check if a URL already exists in user's collections.

**Type:** `query`

**Input:**

```typescript
{
  url: string; // Valid URL
}
```

**Returns:**

```typescript
{
  itemExists: boolean;
  itemId: string | null;
  collectionIds: string[];
}
```

---

### Collections Router (`collections.*`)

Manage collections of items.

#### `collections.getUserCollections`

Get the root collections accessible by the current user.

**Type:** `query`

**Input:**

```typescript
{
  sortBy?: 'createdAt' | 'updatedAt' | 'title';
  order?: 'asc' | 'desc';
}
```

**Returns:**

```typescript
Array<{
  id: string;
  title: string;
  createdAt: Date;
  role: "owner" | "admin" | "member";
  isShared: boolean;
}>;
```

---

#### `collections.get`

Get a root collection or sub-collection with its items. Root collections also include items from their sub-collections.

**Type:** `query`

**Input:**

```typescript
{
  id: string; // Collection ID
}
```

**Returns:**

```typescript
{
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  parentId: string | null;
  role: "owner" | "admin" | "member";
  items: Array<Item & { subCollection: { id: string; title: string } | null }>;
  children: Array<{
    id: string;
    title: string;
    createdAt: Date;
    updatedAt: Date;
    itemCount: number;
  }>;
  pagination: {
    hasMore: false;
    nextCursor: null;
  }
}
```

---

#### `collections.create`

Create a new collection.

**Type:** `mutation`

**Input:**

```typescript
{
  title: string; // Collection name
}
```

**Returns:** Created collection object

---

#### `collections.update`

Update collection details.

**Type:** `mutation`

**Input:**

```typescript
{
  id: string;
  title: string;
}
```

**Returns:** Updated collection object

**Permissions:** Owner or Admin

---

#### `collections.delete`

Delete a collection. Deleting a root also deletes its sub-collections. Dex deletes items that lose their last collection link.

**Type:** `mutation`

**Input:**

```typescript
{
  id: string;
  preserveItems?: boolean;
  destinationCollectionId?: string;
}
```

**Returns:** Success confirmation

**Permissions:** Owner or Admin

**Note:** When deleting a sub-collection, set `preserveItems: true` to move its items to the root by default. To use another destination in the same root, pass `destinationCollectionId` with `preserveItems: true`.

---

#### `collections.addItem`

Add an existing item to a collection.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  itemId: string;
}
```

**Returns:** Success confirmation

---

#### `collections.removeItem`

Remove an item from a collection.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  itemId: string;
}
```

**Returns:** Success confirmation

**Note:** Dex deletes the item when this removes its last collection link.

---

#### `collections.copyItem`

Copy an item from one collection to another.

**Type:** `mutation`

**Input:**

```typescript
{
  itemId: string;
  fromCollectionId: string;
  toCollectionId: string;
}
```

**Returns:** Success confirmation

**Note:** Item exists in both collections after this operation.

---

#### `collections.moveItem`

Move an item from one collection to another.

**Type:** `mutation`

**Input:**

```typescript
{
  itemId: string;
  fromCollectionId: string;
  toCollectionId: string;
}
```

**Returns:** Success confirmation

**Note:** Item is removed from source collection.

---

#### `collections.getCollectionsAndItemsCount`

Get the distinct item count for each accessible root collection, including its sub-collections.

**Type:** `query`

**Input:** None

**Returns:**

```typescript
Array<{
  id: string;
  itemCount: number;
}>;
```

---

### Collection Access Router (`collectionAccess.*`)

Manage collection sharing and permissions.

#### `collectionAccess.getMembers`

Get all members of a root collection.

**Type:** `query`

**Input:**

```typescript
{
  collectionId: string;
}
```

**Returns:**

```typescript
Array<{
  userId: string;
  role: "owner" | "admin" | "member";
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  } | null;
  joinedAt: Date;
}>;
```

---

#### `collectionAccess.addMember`

Add a new member to a collection.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  userId: string;
  role: "admin" | "member";
}
```

**Returns:** Success confirmation

**Permissions:** Owner or Admin

**Note:** Cannot add users as owner (use transferOwnership instead).

---

#### `collectionAccess.removeMember`

Remove a member from a collection.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  userId: string;
}
```

**Returns:** Success confirmation

**Permissions:** Owner or Admin

**Note:** The target must have the `member` role.

---

#### `collectionAccess.promoteMemberToAdmin`

Promote a member to admin role.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  userId: string;
}
```

**Returns:** Success confirmation

**Permissions:** Owner or Admin

---

#### `collectionAccess.demoteAdminToMember`

Demote an admin to member role.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  userId: string;
}
```

**Returns:** Success confirmation

**Permissions:** Owner or Admin

---

#### `collectionAccess.transferOwnership`

Transfer collection ownership to another user.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
  newOwnerId: string;
}
```

**Returns:** Success confirmation

**Permissions:** Owner only

**Note:** Previous owner becomes an admin after transfer.

---

#### `collectionAccess.leaveCollection`

Leave a collection (remove self).

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
}
```

**Returns:** Success confirmation

**Note:** The last owner must transfer ownership before leaving.

---

#### `collectionAccess.stepDownFromAdmin`

Step down from admin to member role.

**Type:** `mutation`

**Input:**

```typescript
{
  collectionId: string;
}
```

**Returns:** Success confirmation

---

### API Keys Router (`apiKeys.*`)

Manage API keys for programmatic access.

#### `apiKeys.create`

Create a new API key.

**Type:** `mutation`

**Input:**

```typescript
{
  name: string;                    // Descriptive name
  mode: 'full_access' | 'collection_specific';
  expiresIn?: number;              // Seconds (omit for no expiry)
  collectionIds?: string[];        // Optional root collection grants for collection_specific mode
}
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  key: string; // Full key (shown only once!)
  mode: "full_access" | "collection_specific";
  createdAt: Date;
}
```

**Important:** The full `key` is only returned once. Store it securely!

---

#### `apiKeys.list`

List all API keys for the current user.

**Type:** `query`

**Input:** None

**Returns:**

```typescript
Array<{
  id: string;
  name: string;
  prefix: string;
  start: string; // First few characters of key
  mode: string;
  enabled: boolean;
  expiresAt: Date | null;
  lastRequest: Date | null;
  requestCount: number;
  createdAt: Date;
}>;
```

**Note:** Full keys are never returned after creation.

---

#### `apiKeys.delete`

Delete an API key.

**Type:** `mutation`

**Input:**

```typescript
{
  keyId: string;
}
```

**Returns:** Success confirmation

---

#### `apiKeys.grantCollectionAccess`

Grant an API key access to a specific collection.

**Type:** `mutation`

**Input:**

```typescript
{
  apiKeyId: string;
  collectionId: string;
}
```

**Returns:** Success confirmation

**Note:** Only applicable for collection_specific mode API keys.

---

#### `apiKeys.revokeCollectionAccess`

Revoke an API key's access to a collection.

**Type:** `mutation`

**Input:**

```typescript
{
  apiKeyId: string;
  collectionId: string;
}
```

**Returns:** Success confirmation

---

### Users Router (`users.*`)

Search and find users.

#### `users.search`

Search for users by name or email.

**Type:** `query`

**Input:**

```typescript
{
  query: string; // Search term (min 1 character)
}
```

**Returns:**

```typescript
Array<{
  id: string;
  name: string;
  email: string;
  image: string | null;
}>;
```

**Note:** Limited to 10 results. Only searches active users if waitlist is enabled.

---

### OGP Router (`ogp.*`)

Fetch metadata and embedding information for URLs.

#### `ogp.getOembed`

Get oEmbed data for a URL.

**Type:** `query` (public, no auth required)

**Input:**

```typescript
{
  url: string; // Valid URL
}
```

**Returns:**

```typescript
{
  title?: string;
  author_name?: string;
  html?: string;
  description?: string;
  [key: string]: unknown;
} | null
```

---

#### `ogp.canIframe`

Check if a URL can be embedded in an iframe.

**Type:** `query` (public, no auth required)

**Input:**

```typescript
{
  url: string; // Valid URL
}
```

**Returns:** `boolean`

**Note:** Checks X-Frame-Options and Content-Security-Policy headers.

---

## MCP Server API

DEX includes a Model Context Protocol (MCP) server for AI assistant integration.

**Endpoint:** `POST /mcp`

**Authentication:** Dex API key (`X-API-Key` header) or WorkOS bearer token when WorkOS OAuth is enabled

**Protocol:** JSON-RPC 2.0

### WorkOS MCP OAuth

Enable OAuth for MCP by setting all three variables together: `WORKOS_API_KEY` (a WorkOS API key; production requires `sk_live_`), `WORKOS_ISSUER` (the HTTPS AuthKit issuer), and `MCP_RESOURCE_URL` (the public HTTPS URL ending in `/mcp`, which must match the JWT audience). Any active DEX user can connect a WorkOS-enabled MCP client; there is no demo-user allowlist. See [WorkOS MCP OAuth](./WORKOS_MCP.md) for the WorkOS dashboard and production rollout checklist.

- `GET /.well-known/oauth-protected-resource/mcp` publicly advertises the protected resource and its WorkOS authorization server when OAuth is enabled.
- WorkOS must have Client ID Metadata Document (and Dynamic Client Registration for older clients) enabled, `MCP_RESOURCE_URL` registered as a Resource Indicator (set as default so clients that omit `resource` still get the right audience), and the Login URI set to `<FRONTEND_URL>/connect/mcp`.
- `/connect/mcp` is the browser handoff. Read scopes are selected by default for eligible roots. Write scopes require individual opt-in. DEX validates the selection against the user's memberships and roles, then asks WorkOS to complete the connection with a single signed consent option that summarizes the access.
- `POST /api/mcp/connect` accepts `{ externalAuthId }` to start a transaction and `{ collections: [{ id, scopes }], allowRootCreate? }` to complete one. It requires at least one root collection and at least one scope per row. The completion cookie is single-use and expires after five minutes. `allowRootCreate` is honored only when at least one selected root also grants `collections:write`.
- A `Bearer` token is accepted only when its WorkOS signature, issuer, audience, subject, and signed grant are valid, and the user is still active and still a member of every granted collection. Access is re-checked on every request, so losing a membership revokes it immediately. Users can list and disconnect their OAuth connections in Settings → MCP (`mcp.listConnections` and `mcp.revokeConnection` tRPC procedures); revocation rejects the grant starting with the next request, even if the WorkOS token has not expired.
- Each collection carries its own scopes. `items:search` enables `search_items`, `items:read` enables `get_items_by_id` and `get_collection_items`, and `collections:read` enables `view_collections`. Sub-collections inherit their root's scopes.
- `items:write` enables `add_item_to_collection` within the granted root and its sub-collections, subject to live item-add permission. Saves use available page metadata when AI enrichment is unavailable. `collections:write` enables `create_collection` under a granted root if the user has live collection-update permission; creating a new top-level collection also requires `allowRootCreate` at connect time. New roots created through a connection inherit only the scopes already approved in that WorkOS consent and remain subject to live membership. Other connections must grant access to that root explicitly. Existing read-only tokens stay read-only.
- Grant shape: `v3|<grant-id>` (UUID stored in Dex with per-collection scopes and `allow_root_create`). Legacy tokens may still carry `v2|<collection-id>:<letters>,...` where the letters are `s` (search), `r` (read), `c` (browse), `w` (add items), and `m` (create sub-collections / roots when enabled at connect time). Reconnect to move to `v3` grants.

### Available Tools

The return examples show the JSON payload after parsing the MCP text result in `content[0].text`.

#### `test_echo`

Echo test for connection verification.

**Input:**

```json
{
  "message": "Hello"
}
```

**Returns:**

```json
{
  "echoedMessage": "Hello",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "serverName": "dex-mcp-server",
  "actorType": "api_key",
  "actorMode": "full_access"
}
```

---

#### `view_collections`

List the root collections accessible by the API key and their sub-collections. Root collections have `parentId: null`.

**Input:** `{}`

**Returns:**

```json
{
  "collections": [
    {
      "id": "01963354-9110-7494-b31b-c2747768e101",
      "title": "Reading List",
      "parentId": null
    },
    {
      "id": "01963354-9110-7494-b31b-c2747768e102",
      "title": "JavaScript",
      "parentId": "01963354-9110-7494-b31b-c2747768e101"
    }
  ]
}
```

---

#### `add_item_to_collection`

Add one HTTP or HTTPS URL to a collection. Pass a collection ID returned by `view_collections`.

**Input:**

```json
{
  "collectionId": "01963354-9110-7494-b31b-c2747768e101",
  "url": "https://example.com/js"
}
```

**Returns:**

```json
{
  "success": true,
  "alreadyExisted": false,
  "item": {
    "id": "01963354-9110-7494-b31b-c2747768e104",
    "title": "JavaScript Tutorial",
    "url": "https://example.com/js",
    "tldr": "Learn JavaScript basics...",
    "tags": ["javascript"]
  }
}
```

---

#### `search_items`

Search accessible items by relevance. Pass a nonblank query of up to 200 characters, an optional whole-number `limit` from 1 to 50 (default 25), and the previous page’s `pagination.nextCursor` as `cursor` to continue the same search.

**Input:**

```json
{
  "query": "javascript",
  "limit": 10
}
```

**Returns:**

```json
{
  "query": "javascript",
  "resultCount": 1,
  "items": [
    {
      "id": "01963354-9110-7494-b31b-c2747768e104",
      "title": "JavaScript Tutorial",
      "url": "https://example.com/js",
      "tldr": "Learn JavaScript basics...",
      "tags": ["javascript"],
      "placements": [
        {
          "id": "01963354-9110-7494-b31b-c2747768e101",
          "name": "Reading List",
          "parent": null
        }
      ]
    }
  ],
  "pagination": { "hasMore": false, "nextCursor": null },
  "message": "No more items after this page."
}
```

---

#### `create_collection`

Create a root collection. Pass an existing root collection's ID as `parentId` to create a sub-collection.

**Input:**

```json
{
  "title": "New Reading List"
}
```

**Returns:**

```json
{
  "success": true,
  "collection": {
    "id": "01963354-9110-7494-b31b-c2747768e103",
    "title": "New Reading List",
    "parentId": null
  }
}
```

**Note:** Only available for full_access mode API keys.

---

#### `get_collection_items`

List items newest first. A root collection includes items from its sub-collections, with each item appearing once. Pass `collectionId` and an optional whole-number `limit` from 1 to 50 (default 25). For the next page, pass the previous response's `pagination.nextCursor` as `cursor`.

The response contains `success`, `pagination` (`hasMore` and `nextCursor`), and `collection` (`id`, `title`, `role`, `resultCount`, and `items`). Items include their accessible `placements`.

---

#### `get_items_by_id`

Retrieve accessible items by passing `itemIds`, an array of one to five distinct IDs. The response contains `success`, `resultCount`, `items` with their accessible `placements`, and `notFound` with the IDs that were not returned.

---

## Error Handling

### tRPC Error Codes

| Code                    | Description                         |
| ----------------------- | ----------------------------------- |
| `BAD_REQUEST`           | Invalid input or malformed request  |
| `UNAUTHORIZED`          | Not authenticated                   |
| `FORBIDDEN`             | Insufficient permissions            |
| `NOT_FOUND`             | Resource not found                  |
| `CONFLICT`              | Resource already exists or conflict |
| `INTERNAL_SERVER_ERROR` | Server error                        |

### Error Response Format

```typescript
{
  error: {
    code: 'UNAUTHORIZED',
    message: 'You must be logged in to access this resource'
  }
}
```

### Common Errors

**401 Unauthorized:**

- A protected tRPC request has no valid session.
- An MCP request has a missing, invalid, expired, revoked, or rate-limited API key.

**403 Forbidden:**

- Insufficient permissions for collection
- Trying to perform owner-only action as admin/member

**404 Not Found:**

- Collection, item, or user doesn't exist
- User doesn't have access to resource

**409 Conflict:**

- Item already exists in collection
- Duplicate collection title (if enforced)

---

## Rate Limiting

Better Auth configures new MCP API keys with `maxRequests: 100` and `timeWindow: 60` (milliseconds). Existing keys use their stored settings.

When key verification fails, including when the limit is exceeded, `/mcp` returns HTTP `401` with the generic JSON-RPC error below. The response carries no rate-limit headers.

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32600,
    "message": "Invalid request: Invalid or expired API key"
  },
  "id": null
}
```

---

## TypeScript Client Usage

### Setup

This browser example uses the existing Dex sign-in session.

```typescript
import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@repo/server/trpc";

const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: "http://localhost:8787/api/trpc",
      fetch: (url, options) =>
        fetch(url, { ...options, credentials: "include" }),
    }),
  ],
});
```

### Making Requests

**Query:**

```typescript
const collections = await trpc.collections.getUserCollections.query({
  sortBy: "updatedAt",
  order: "desc",
});
```

**Mutation:**

```typescript
const newCollection = await trpc.collections.create.mutate({
  title: "My New Collection",
});
```

### React Hooks

```typescript
import { trpc } from '~/lib/trpc';

function CollectionList() {
  const { data, isLoading } = trpc.collections.getUserCollections.useQuery();
  const createMutation = trpc.collections.create.useMutation();

  const handleCreate = async () => {
    await createMutation.mutateAsync({ title: 'New Collection' });
  };

  if (isLoading) return <div>Loading...</div>;

  return <div>{/* Render collections */}</div>;
}
```

---

## Best Practices

1. **Use TypeScript:** Take advantage of end-to-end type safety
2. **Handle Errors:** Always catch and handle tRPC errors gracefully
3. **Batch Requests:** tRPC batches queries automatically for performance
4. **Cache Wisely:** Use TanStack Query for intelligent caching
5. **Secure API Keys:** Never expose API keys in client-side code
6. **Check Permissions:** Verify user has access before showing UI actions
7. **Validate Input:** Use Zod schemas for runtime validation

---

For more details on the architecture and implementation, see [ARCHITECTURE.md](./ARCHITECTURE.md).
