# Dex server

Install dependencies, configure the server environment, and run database migrations as described in the [Development Guide](../../docs/DEVELOPMENT.md).

Start the server in development mode from the repository root:

```bash
pnpm --filter @repo/server dev
```

Build and start the production server locally:

```bash
pnpm --filter @repo/server build
pnpm --filter @repo/server start
```
