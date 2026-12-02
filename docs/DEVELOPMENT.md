# Development and deployment

## Local setup

Use Node.js 22.13 or newer, pnpm 10.28.1, and Docker with Compose. Start from `shrishti` for the current development line.

```sh
pnpm install --frozen-lockfile
cp apps/server/sample.env apps/server/.env
cp apps/web/sample.env apps/web/.env
```

## Environment

Set server values in `apps/server/.env`.

| Variable                                   | Use                                                                                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB_URL`                                   | Application PostgreSQL connection. The local Compose default is `postgres://postgres:postgres@localhost:5432/postgres`.                                              |
| `BACKEND_URL`, `FRONTEND_URL`              | Server and web origins. Use `http://localhost:8787` and `http://localhost:5173` locally.                                                                             |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth credentials. Register `http://localhost:8787/api/auth/callback/google` or the equivalent HTTPS backend callback.                                        |
| `GROQ_API_KEY`                             | Server-side credential for generating link summaries and tags. A participant's chat key is separate.                                                                 |
| `AI_KEY_ENCRYPTION_SECRET`                 | Must be 64 hex characters. Generate once with `openssl rand -hex 32` and retain it across restarts to decrypt existing Model Keys.                                   |
| `YOUTUBE_API_KEY`, `TAVILY_API_KEY`        | YouTube metadata and agent web search. The env schema expects these variables to exist, so keep their empty sample entries if you aren't testing those integrations. |
| `WAITLIST_ENABLED`                         | Use `false` for normal local development. With `true`, fill all six Gmail and Grist fields listed below.                                                             |
| `MASTRA_STUDIO_URL`                        | Trusted Studio origin, typically `http://localhost:3002`.                                                                                                            |
| `OBSERVABILITY_DB_URL`                     | Optional separate PostgreSQL connection for Mastra observability. Defaults to `DB_URL`.                                                                              |
| `MASTRA_ADMIN_EMAILS`                      | Studio admin allowlist for the working-tree auth changes. Use comma-separated verified Google account emails.                                                        |
| `PORT`                                     | Hono listen port. Defaults to 8787.                                                                                                                                  |

The enabled waitlist requires `GMAIL_USER`, `GOOGLE_APP_PASSWORD`, `GRIST_API_KEY`, `GRIST_DOC_ID`, `GRIST_TABLE_ID`, and `GRIST_AUTH_TOKEN`. For self-hosted production, configure a stable Better Auth secret through `BETTER_AUTH_SECRET`. Keep credentials in your local environment or deployment secret store.

Set `VITE_BACKEND_URL=http://localhost:8787/` in `apps/web/.env`. Keep the trailing slash because the tRPC client appends its path directly.

## Run and verify

```sh
pnpm db:up
pnpm db:migrate
pnpm --parallel --filter @repo/server --filter @repo/web dev
```

The web app serves on port 5173 and the backend serves on port 8787. If Vite selects a different port, align `FRONTEND_URL` before testing OAuth. Use `pnpm db:studio` to inspect the local database and `pnpm db:down` to stop it.

```sh
pnpm build
pnpm check-types
pnpm lint
pnpm test
```

The server builds with tsup, the web with Vite, and the extension with WXT. The server's `trpc-typegen` script emits the declarations used by other packages. `pnpm --filter @repo/server test:observability` runs a separate PostgreSQL-backed integration test. See the observability guide for setup and targeted checks. [Mastra observability](OBSERVABILITY.md)

For schema changes, update the Drizzle schema in `apps/server/src/db/schema`, run `pnpm db:generate`, inspect the generated SQL and journal, and apply the migration with `pnpm db:migrate` against a test database. Run migrations from the checkout with access to the deployment's database URL.

## Extension development

Set `WXT_BACKEND_URL=http://localhost:8787` and `WXT_FRONTEND_URL=http://localhost:5173` in `apps/extension/.env.local`. Run `pnpm --filter dex dev`, then use **Load unpacked** at `chrome://extensions/` with `apps/extension/.output/chrome-mv3-dev/`. The browser action or **Ctrl+Shift+X** (**Cmd+Shift+X** on macOS) opens the overlay on a normal webpage.

Use `pnpm --filter dex build` for a Chrome build or `pnpm --filter dex zip` for a distribution ZIP. The Firefox equivalents are `dev:firefox`, `build:firefox`, and `zip:firefox`.

## Deployment

- The automatic workflows in `.github/workflows` are wired to `main`. The web workflow builds with the configured `VITE_BACKEND_URL` and deploys to Cloudflare Workers. The server workflow builds and pushes an image to DigitalOcean Container Registry. The database migration workflow is separate.
- For a standalone stack, set the server env file and point `DB_URL` to a PostgreSQL instance reachable from the server container. `docker/docker-compose.app.yml` provides web and server services. `docker/docker-compose.db.yml` provides the separate local database.
- Set the browser-facing API origin as the `VITE_BACKEND_URL` build argument, including the trailing slash. For example, run `VITE_BACKEND_URL=https://api.example.com/ docker compose -f docker/docker-compose.app.yml up -d --build`. The Compose web port is 3000 and the server port is 8787.
- Set the HTTPS web and API origins, register the Google callback, and verify session cookies and CORS in a fresh browser for the chosen domains. Use a same-site web/API pair when possible. Apply migrations and check `GET /ping` before the login smoke test.
- New sign-ups default to `waitlist`. In a production web build, the route guard blocks waitlisted accounts even with `WAITLIST_ENABLED=false`. With the current flow, testers sign in first, then gain access after approval. [Pilot readiness](PILOT.md#before-sharing-the-link)

## Troubleshooting

- **Google sign-in returns to the login page.** Check that `BACKEND_URL` and the registered Google callback use the same backend origin. Check `FRONTEND_URL` against the actual web origin and confirm the browser stores the Better Auth session cookie.
- **Sign-in succeeds and the dashboard shows a waitlist.** On a production build, check the account's approval status. Local Vite development permits the waitlist status for testing.
- **Saving a link fails.** Try a public URL and check the server's Groq credentials, quota, and logs. A Model Key entered in the web app serves chat.
- **tRPC types are missing or outdated.** Run `pnpm --filter @repo/server trpc-typegen` from the root and restart the TypeScript server.
- **A container fails to start.** Inspect `docker compose -f docker/docker-compose.app.yml logs server` and confirm that `DB_URL` names a host reachable from inside the container.

Back up the PostgreSQL database before production migrations. Retain the deployment's `AI_KEY_ENCRYPTION_SECRET` in the secret store alongside your restore instructions so restored Model Keys remain usable. If you use a separate observability database and need its history, back it up separately.
