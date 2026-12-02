# Dex

Dex helps you save web links, organize them in collections, and find them again by title, summary, or tag. Use it as a personal reading list or as a shared collection for a project.

## Start using Dex

1. Open your Dex link and sign in with Google. On a waitlisted deployment, return after your access is approved.
2. Create a collection for something you are working on. If the welcome screen closes after creation, open your new collection from the sidebar.
3. Paste a public URL into the collection's **Add a link…** field. Dex fetches page metadata and generates a short summary and tags.
4. Use **Search Dex** in the header to find the link again. On desktop, use **Ctrl+K** or **Cmd+K**.

You can group links in one level of sub-collections, edit summaries and tags, and copy or move links between collections as your role allows. To work together, invite another Dex user from a collection's member controls. They can accept in **Inbox**.

The browser extension can save the page you are viewing. For in-app chat, open **API Keys → Model Keys**, add a key for a supported provider, then open **New Chat** and try “Find the links I saved about [topic].” External MCP clients use a separate **Dex API Key**. [MCP setup](docs/API.md#mcp-server-api)

## Run locally

Use Node.js 22.13 or newer, pnpm 10.28.1, and Docker for local PostgreSQL.

```sh
git clone --branch shrishti https://github.com/asutosh29/dex-demo.git
cd dex-demo
pnpm install --frozen-lockfile
cp apps/server/sample.env apps/server/.env
cp apps/web/sample.env apps/web/.env
```

Configure Google OAuth, the server Groq key for link enrichment, and the encryption secret before continuing. [Environment setup](docs/DEVELOPMENT.md#environment)

```sh
pnpm db:up
pnpm db:migrate
pnpm --parallel --filter @repo/server --filter @repo/web dev
```

Open the web app at <http://localhost:5173>. The API health check is at <http://localhost:8787/ping>.

## Repository guide

| Path             | Contents                                                                |
| ---------------- | ----------------------------------------------------------------------- |
| `apps/web`       | React and Vite app for collections, search, invitations, keys, and chat |
| `apps/server`    | Hono, Better Auth, tRPC, Drizzle, Mastra, and the MCP endpoint          |
| `apps/extension` | WXT browser extension for saving the active tab                         |
| `packages/ui`    | Shared React components and styles                                      |
| `docker`         | Local PostgreSQL and web/server Compose configurations                  |

- [Architecture](docs/ARCHITECTURE.md)
- [Development and deployment](docs/DEVELOPMENT.md)
- [API and MCP reference](docs/API.md)
- [Mastra observability and Studio](docs/OBSERVABILITY.md)
- [Contributing](docs/CONTRIBUTING.md)
- [Pilot and landing-page plan](docs/PILOT.md)

`shrishti` is the active development branch for this work. The checked-in automatic CI, deployment, and migration workflows target `main`.
