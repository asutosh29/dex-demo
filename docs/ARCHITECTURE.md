# Architecture

Dex is a TypeScript monorepo managed with pnpm and Turborepo. React clients share UI through `@repo/ui` and tRPC types through `@repo/server/trpc`. Hono runs the API and hosts Mastra in the same Node.js process.

```mermaid
flowchart LR
  Web["React web app"]
  Extension["WXT extension"]
  Client["External MCP client"]
  Studio["Mastra Studio"]
  Hono["Hono API"]
  Services["Dex services and RBAC"]
  Agent["Mastra Dex agent"]
  DB[("PostgreSQL")]
  Providers["Model and web providers"]

  Web -->|"Session, tRPC and streaming chat"| Hono
  Extension -->|"Session and tRPC"| Hono
  Client -->|"Dex API key and MCP"| Hono
  Studio -->|"Admin session and Mastra API"| Hono
  Hono --> Services
  Hono --> Agent
  Agent --> Services
  Agent --> DB
  Agent --> Providers
  Services --> DB
  Services -->|"Link enrichment"| Providers
```

## Web and extension

The public route `/` renders the Google sign-in screen and waitlist confirmation. `/login` redirects to it. Authenticated routes include `/dashboard`, `/dashboard/:collectionId`, `/dashboard/api-keys`, and `/chat/:threadId?`. A sub-collection is selected with `?sub=<id>` on its root dashboard route. The legacy two-ID route redirects to that shape.

The dashboard offers new-user onboarding, recent captures, a collection sidebar, global search, and an invitation/activity inbox. WXT renders a separate in-page overlay for the active tab and uses the same backend session and collection APIs.

## Collections and links

- `collections.parent_id` links a sub-collection to a root. The service and a database trigger limit nesting to one level. The root's membership determines a user's role in its children.
- `user_collections` holds root memberships. Owners, admins, and members have different capabilities. Invitations target existing Dex users. Accepting an invitation adds the recipient to the root collection.
- `collection_items` links items to collections. Copying a link adds a second association to the same item. Moving changes the association subject to source and destination permissions.
- A save checks collection permissions, normalizes the URL, and tries Open Graph, oEmbed, and page-content extraction. A server-side Groq model generates a TLDR and tags. The service writes the item and collection association in a transaction. The YouTube Data API can enrich supported videos.
- PostgreSQL full-text search ranks matches against the titles, TLDRs, and tags of links the current user saved. To browse links teammates saved, open the shared collection. The collection UI also offers tag filters and layout choices.

The Drizzle schema and migration journal live under `apps/server/src/db`. Better Auth, collection data, invitations, notifications, activity, API key grants, and encrypted model credentials use the application PostgreSQL database.

## Chat and integrations

The web app streams AI SDK v6 messages through `POST /chat`. Hono middleware validates the Dex session and populates Mastra's request context with the session user and requested model. The Dex agent calls collection and item services through tools and can use Tavily web search and page fetch. Mastra stores conversation history and thread-scoped working memory in PostgreSQL. The `threads` tRPC router handles thread management.

The server checks the requested model against its supported list and loads the signed-in user's provider credential. Keys are encrypted at rest with AES-256-GCM. The web chat composer requires a configured Model Key for the selected provider. Model choices are stored in the browser. The working-tree changes also restore the choice when returning to a thread. The server's Groq configuration also powers link enrichment independently of these user credentials.

External clients use the stateless Streamable HTTP endpoint at `/mcp`. It authenticates with `X-API-Key` and scopes each tool using the key owner's collection memberships or explicit grants. Sub-collection access varies by tool. The Studio and observability API uses the `/mastra` prefix. The working-tree Studio auth uses a verified Dex session and a server-side admin allowlist. [API reference](API.md) · [Observability](OBSERVABILITY.md)

## Access and deployment

Better Auth handles Google OAuth via `/api/auth/*`. Protected tRPC procedures require a session and services check collection permissions. The production web router uses account status to gate onboarding. Google sign-in creates accounts in `waitlist` status, and the Grist approval flow can activate them. Turning off the Grist integration with `WAITLIST_ENABLED=false` leaves the production web gate in effect.

For local use, Vite serves the web app on port 5173 and Hono serves on port 8787. The checked-in release workflows publish the web to Cloudflare Workers, push the backend image to DigitalOcean Container Registry, and run database migrations as a separate job. The app Compose file provides a web/server stack that needs a reachable PostgreSQL deployment. [Development and deployment](DEVELOPMENT.md)
