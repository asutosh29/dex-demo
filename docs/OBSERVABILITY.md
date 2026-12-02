# Mastra observability

The Dex workspace declares these Mastra versions. See `pnpm-lock.yaml` for the resolved versions.

| Package                 | Version |
| ----------------------- | ------- |
| `@mastra/core`          | 1.85.0  |
| `@mastra/observability` | 1.24.2  |
| `@mastra/pg`            | 1.37.0  |
| `@mastra/ai-sdk`        | 1.12.0  |
| `mastra` CLI            | 1.40.1  |

Use Node.js 22.13 or newer and pnpm 10.28.1.

## Start the app and Studio

Configure the server and web environment files before starting. [Environment setup](DEVELOPMENT.md#environment)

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

The Studio script connects to port 8787 with the `/mastra` API prefix. Open
Studio's Observability pages to inspect traces, logs, and metrics after running
an agent. Normal chat still requires a configured AI provider key.

## Studio access

The committed `shrishti` server currently serves the Mastra API without Dex
admin authentication. The instructions below apply to the pending Studio auth
changes, which use the existing Dex Google login. Set `MASTRA_ADMIN_EMAILS` in
`apps/server/.env` to a comma-separated list of admin email addresses. Sign into
Dex first, then open Studio in the same browser. Studio sends the existing
session cookie to the API for authentication.
If Studio is already showing an authentication prompt, reload it after signing
into Dex. Studio's built-in sign-in/user interface requires a Mastra EE license
in production; the API session validation and admin checks still apply without
one. Local development supports the user interface without a license.

The Mastra auth provider validates the session with Better Auth and permits only
verified Google accounts on the allowlist with a status other than suspended. Every protected `/mastra` API
requires that identity, including direct requests outside Studio. An empty
allowlist denies all admin access. Regular users can still use application chat
through their Dex session. The admin allowlist stays on the server.

For deployments using different sites for Dex and its API, configure Better Auth's
cookie domain and SameSite policy for those sites; the default localhost and
same-site setup shares the existing login.

## Storage and configuration

`src/mastra/observability.ts` configures the `dex` service with the
`MastraStorageExporter`. It records agent/model/tool spans, correlated logs,
and automatically extracted usage/timing metrics. Mastra applies its default
sensitive data filter to spans. Dex configures `userId`, `provider`, and `model`
as the request-context fields copied into span metadata. The web chat client
also writes chat messages and request body data to the browser console.

`PostgresStoreVNext` keeps agent memory in its existing storage and puts the
observability data in the `dex_observability` schema. Its event-sourced storage
supports logs and metrics as well as in-progress and completed traces. Existing
legacy trace tables retain their data in their original schema.

No external observability account or extra API key is required. Locally, the
observability database defaults to `DB_URL`. To use a separate PostgreSQL instance,
set `OBSERVABILITY_DB_URL` in `apps/server/.env`. The adapter manages its schema
and day partitions automatically. On the shared local database, its advisory
warning about sharing the primary instance is expected.

## Verification

Start PostgreSQL, configure the server `.env`, and apply the app migrations on a local test database.

```sh
pnpm --filter @repo/server check-types
pnpm --filter @repo/server test:observability
pnpm build
```

When the pending test scripts are present, also run
`pnpm --filter @repo/server test:regressions` and `pnpm --filter @repo/web test`.

The integration test creates isolated schemas, verifies parent/child spans,
credential redaction, request metadata, correlated logs, agent/model spans,
metrics, and complete AI SDK v6 chat streaming through Hono. It drops its test
schemas afterward. Model responses are mocked, so the test does not call a
paid model provider or require a model API key.

With the pending Studio auth changes enabled, set `DEX_SESSION_COOKIE` in your
local shell to the cookie header value (`name=value`) from a signed-in Dex admin
session. Pass it to the CLI as shown below. On the committed server, omit the
`--header` line.

```sh
pnpm --filter @repo/server exec mastra api \
  --url http://localhost:8787 --server-api-prefix /mastra \
  --header "Cookie: $DEX_SESSION_COOKIE" \
  trace list '{"page":0,"perPage":10}'
```
