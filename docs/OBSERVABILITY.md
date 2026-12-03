# Mastra observability

The table lists the Mastra versions resolved in this branch's `pnpm-lock.yaml`.

| Package                 | Version |
| ----------------------- | ------- |
| `@mastra/core`          | 1.85.0  |
| `@mastra/observability` | 1.24.2  |
| `@mastra/pg`            | 1.37.0  |
| `@mastra/ai-sdk`        | 1.12.0  |
| `mastra` CLI            | 1.40.1  |

The lockfile records the complete compatible dependency set. Use Node.js
22.13 or newer and pnpm 10.28.1.

## Start the app and Studio

Before running migrations or starting the app, configure `apps/server/.env` and
`apps/web/.env` using the [Development Guide](./DEVELOPMENT.md#environment-configuration).

For Studio access, set `MASTRA_ADMIN_PASSWORD` in `apps/server/.env` before
starting the server. Use at least 32 characters, such as the output of
`openssl rand -hex 32`. The server registers the Studio API only when this
variable is set.

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm db:up
pnpm db:migrate
pnpm --parallel --filter @repo/server --filter @repo/web dev
```

In another terminal:

```sh
pnpm --filter @repo/server mastra:studio
```

- Dex: http://localhost:5173
- API: http://localhost:8787
- Studio: http://localhost:3002

Studio connects to port 8787 with the `/mastra` API prefix. Enter the admin
password in Studio, then open its Observability pages to inspect traces, logs,
and metrics after running an agent. Dex chat uses the server-funded model when
available or a saved AI provider key.

## Storage and configuration

`src/mastra/observability.ts` configures the `dex` service with the
`MastraStorageExporter`. It records agent/model/tool spans, correlated logs,
and automatically extracted usage/timing metrics. The built-in sensitive data
filter is enabled by default. Only `userId`, `provider`, and `model` are copied
from request context into span metadata; raw request headers, bodies, and
resolved model objects are not logged.

`PostgresStoreVNext` keeps agent memory in its existing storage and puts the
observability data in the `dex_observability` schema. Its event-sourced storage
supports logs and metrics as well as in-progress and completed traces. Existing
legacy trace tables are preserved; their data is not copied into the new schema.

No external observability account or extra API key is required. Locally, the
observability database defaults to `DB_URL`. To use a separate PostgreSQL instance,
set `OBSERVABILITY_DB_URL` in `apps/server/.env`. The adapter manages its schema
and day partitions automatically. On the shared local database, its advisory
warning about sharing the primary instance is expected.

## Verification

Start PostgreSQL, configure the server `.env`, then run:

```sh
pnpm --filter @repo/server check-types
pnpm --filter @repo/server test:observability
pnpm build
```

The integration test creates isolated schemas, verifies parent/child spans,
credential redaction, request metadata, correlated logs, agent/model spans,
metrics, and complete AI SDK v6 chat streaming through Hono. It drops its test
schemas afterward. Model responses are mocked, so the test does not call a
paid model provider or require a model API key.

To inspect the running API, set `MASTRA_ADMIN_PASSWORD` in your current shell to the same value as the server.

```sh
pnpm --filter @repo/server exec mastra api \
  --url http://localhost:8787 --server-api-prefix /mastra \
  --header "Authorization: Bearer ${MASTRA_ADMIN_PASSWORD}" \
  trace list '{"page":0,"perPage":10}'
```
