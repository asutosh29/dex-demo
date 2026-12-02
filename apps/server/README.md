# Dex server

The Node.js server uses Hono, Better Auth, tRPC, Drizzle, and Mastra. It hosts application chat and a Streamable HTTP MCP endpoint.

From the repository root, configure `apps/server/.env`, start PostgreSQL, and run `pnpm db:migrate` followed by `pnpm --filter @repo/server dev`. The API listens on port 8787 by default. Use `GET /ping` for a health check.

- `pnpm --filter @repo/server build` bundles the server with tsup.
- `pnpm --filter @repo/server trpc-typegen` emits the client-facing API declarations.
- [Environment and migrations](../../docs/DEVELOPMENT.md)
- [API and MCP](../../docs/API.md)
- [Mastra Studio and observability](../../docs/OBSERVABILITY.md)
