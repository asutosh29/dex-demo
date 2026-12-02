# Dex web app

The React and Vite app provides Google sign-in, collections and search, member invitations, model and MCP keys, and streaming chat.

From the repository root, set up the server and database, copy `apps/web/sample.env` to `apps/web/.env`, and run `pnpm --filter @repo/web dev`. The default web URL is <http://localhost:5173>. Include a trailing slash in `VITE_BACKEND_URL`.

- `pnpm --filter @repo/web build` builds the static assets in `dist`.
- `pnpm --filter @repo/web check-types` checks the client types after server type generation.
- [Local setup and deployment](../../docs/DEVELOPMENT.md)
- [Web routes and chat](../../docs/ARCHITECTURE.md)
