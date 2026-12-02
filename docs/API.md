# API reference

Dex's Hono server defaults to `http://localhost:8787`.

| Surface           | Route                    | Credentials                                                                                   |
| ----------------- | ------------------------ | --------------------------------------------------------------------------------------------- |
| Health check      | `GET /ping`              | Public                                                                                        |
| Better Auth       | `/api/auth/*`            | Google OAuth and Dex session cookies                                                          |
| tRPC              | `/api/trpc/*`            | Dex session for protected procedures                                                          |
| Application chat  | `POST /chat`             | Dex session and a configured Model Key for normal web use                                     |
| External MCP      | `/mcp`                   | `X-API-Key` containing a Dex API Key                                                          |
| Mastra API        | `/mastra/*`              | See the [Studio access guide](OBSERVABILITY.md#studio-access) for the working-tree admin auth |
| Waitlist approval | `POST /waitlist/approve` | `Authorization` matching the configured Grist token                                           |

## tRPC

Use the exported `AppRouter` type from `@repo/server/trpc`. The web and extension clients forward the session cookie. The router and its Zod schemas are the source for inputs and output types. [Router registration](../apps/server/src/trpc/index.ts)

```ts
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@repo/server/trpc";

const dex = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: "http://localhost:8787/api/trpc",
      fetch: (url, options) =>
        fetch(url, { ...options, credentials: "include" }),
    }),
  ],
});

const collection = await dex.collections.create.mutate({
  title: "Reading list",
});
await dex.items.create.mutate({
  url: "https://example.com/",
  collectionId: collection.id,
});
const results = await dex.items.search.query({ query: "example" });
```

| Router             | Procedures                                                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`            | `create`, `update`, `search`, `getRecents`, `checkItemExists`                                                                                                          |
| `collections`      | `getUserCollections`, `getCollectionsAndItemsCount`, `get`, `create`, `getSubCollections`, `move`, `update`, `delete`, `addItem`, `removeItem`, `copyItem`, `moveItem` |
| `collectionAccess` | `getMembers`, `addMember`, `removeMember`, `promoteMemberToAdmin`, `demoteAdminToMember`, `transferOwnership`, `leaveCollection`, `stepDownFromAdmin`                  |
| `invitations`      | `create`, `bulkCreate`, `getPending`, `accept`, `reject`, `cancel`, `getPendingCount`                                                                                  |
| `notifications`    | `getUnifiedFeed`, `getUnreadCount`, `markAsRead`, `markAllAsRead`                                                                                                      |
| `apiKeys`          | `create`, `list`, `grantCollectionAccess`, `revokeCollectionAccess`, `delete`                                                                                          |
| `aiKeys`           | `list`, `store`, `delete`, `check`                                                                                                                                     |
| `threads`          | `create`, `list`, `getHistory`, `rename`, `delete`                                                                                                                     |
| `users`            | `search`                                                                                                                                                               |
| `ogp`              | `getOembed`, `canIframe` (public)                                                                                                                                      |

- `collections.create` accepts `{ title, parentId? }`. Omit `parentId` for a root. `getSubCollections` takes `{ parentId }`, and `move` takes `{ collectionId, newParentId }` to reparent a child. Children inherit the root membership.
- `collections.copyItem` and `collections.moveItem` take `{ itemId, fromCollectionId, toCollectionId }`. The source and destination must allow the operation. A copy shares the underlying item ID.
- `items.create` accepts `{ url, collectionId? }`. A successful save includes metadata, a generated TLDR, and tags. `items.search` searches links saved by the current user and accepts PostgreSQL web-search syntax, including quoted phrases and `OR`.
- `invitations.create` accepts `{ collectionId, userId, role }` with `role` set to `member` or `admin`. The recipient uses `accept` or `reject` with `{ invitationId }`.
- `aiKeys.store` accepts `{ provider, key, label? }`. Supported provider IDs are `openai`, `anthropic`, `groq`, `google`, and `openrouter`. The list and store responses return metadata without the model secret.
- `threads.getHistory` takes `{ threadId }`. `threads.rename` clones the conversation under a new ID and returns the replacement thread. Clients should use that ID after renaming.

## Application chat

The web app uses AI SDK v6 `DefaultChatTransport` to post to `/chat` with credentials included. It sends the latest UI message, the thread and resource identifiers in `memory`, and the provider and model ID in `data`. The server takes the tool identity from the authenticated Dex session. Use `@repo/web`'s transport and model selector as the reference for integration. [Chat provider](../apps/web/src/components/providers/chat-provider.tsx)

## MCP server API

In the web app, open **API Keys → Dex API Keys** and create a key. Choose **Collection-Specific** and grant a collection to scope an integration. Full Access keys use the key owner's collection memberships and can create collections. Use the full key in the MCP client's `X-API-Key` header and keep it private.

`view_collections` includes children of roots in scope, and `add_item_to_collection` checks access against the destination's root. `search_items` covers links saved by the key owner that belong directly to a collection in scope. `get_items_by_id` also scopes matches by direct collection membership. For `get_collection_items`, pass a collection ID directly in scope. Reading a root returns items from its children as well.

For clients that support Streamable HTTP, set the URL to `http://localhost:8787/mcp` or the equivalent HTTPS endpoint on your deployment. If your client accepts only a local stdio command, a bridge such as `mcp-remote` can connect it:

```json
{
  "mcpServers": {
    "dex": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://api.example.com/mcp",
        "--header",
        "X-API-Key: YOUR_DEX_API_KEY"
      ]
    }
  }
}
```

| Tool                     | Input                               | Result                                                                 |
| ------------------------ | ----------------------------------- | ---------------------------------------------------------------------- |
| `test_echo`              | `{ message }`                       | Connection check                                                       |
| `view_collections`       | `{}`                                | Accessible collections and their children                              |
| `add_item_to_collection` | `{ collectionId, url }`             | Saves a single URL                                                     |
| `search_items`           | `{ query }`                         | Searches links saved by the key owner within scope                     |
| `create_collection`      | `{ title, parentId? }`              | Creates a root or sub-collection with Full Access                      |
| `get_collection_items`   | `{ collectionId, limit?, cursor? }` | Lists items. The limit for direct items defaults to 25 and caps at 50. |
| `get_items_by_id`        | `{ itemIds }`                       | Fetches one to five known IDs within scope                             |

Try `view_collections` after connecting. If `pagination.hasMore` is true, pass `pagination.nextCursor` as `cursor` on the next request. Every page for a root appends all child items, so those items can repeat and the total can exceed `limit`. Tool responses are MCP content blocks. Authentication failures return HTTP 401. [MCP implementation](../apps/server/src/mcp/server.ts)
