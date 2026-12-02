<p align="center">
  <img src="apps/web/public/logo.svg" alt="Dex Logo" width="80" height="80">
</p>

<h1 align="center">Dex</h1>

<p align="center">
  <strong>Pokedex for the web</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22.13-brightgreen" alt="Node.js 22.13 or newer">
  <img src="https://img.shields.io/badge/pnpm-10.28.1-orange" alt="pnpm 10.28.1">
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#documentation">Documentation</a> •
  <a href="#contributing">Contributing</a>
</p>

Dex helps you save web links, organize them in collections, and find them again by title, summary, or tag. Use it as a personal reading list or as a shared collection for a project.

## Start using Dex

1. Open your Dex link and sign in with Google. On a waitlisted deployment, return after your access is approved.
2. Create a collection for something you are working on. If the welcome screen closes after creation, open your new collection from the sidebar.
3. Paste a public URL into the collection's **Add a link…** field. Dex fetches page metadata and generates a short summary and tags.
4. Use **Search Dex** in the header to find the link again. On desktop, use **Ctrl+K** or **Cmd+K**.

You can group links in one level of sub-collections, edit summaries and tags, and copy or move links between collections as your role allows. To work together, invite another Dex user from a collection's member controls. They can accept in **Inbox**.

The browser extension can save the page you are viewing. For in-app chat, open **API Keys → Model Keys**, add a key for a supported provider, then open **New Chat** and try “Find the links I saved about [topic].” External MCP clients use a separate **Dex API Key**. [MCP setup](docs/API.md#mcp-server-api)

## Features

- **Collections** group links by topic in root collections and one level of sub-collections.
- **Summaries and tags** are generated when you save a link and can be edited afterward.
- **Full-text search** finds links you saved by title, summary, or tag.
- **Team collaboration** lets Dex users invite teammates into collections with owner, admin, and member roles.
- **Browser extension** saves the active page to a collection. Open it with **Ctrl+Shift+X** or **Cmd+Shift+X** on macOS.
- **Chat and MCP** let you work with collections from Dex chat or an external MCP client.
- **Dark mode** is available in the web app.

## Tech Stack

| Layer          | Technology                                  |
| -------------- | ------------------------------------------- |
| Frontend       | React, Vite, Tailwind CSS, Radix UI         |
| Backend        | Hono, tRPC, Drizzle ORM, PostgreSQL         |
| Extension      | WXT, Manifest V3 for Chrome                 |
| Authentication | Better Auth, Google OAuth                   |
| AI             | Mastra, AI SDK, Groq for link enrichment    |
| Monorepo       | Turborepo, pnpm workspaces                  |
| Deployment     | Docker, Cloudflare Workers, DigitalOcean CR |

## Quick Start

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

## Project Structure

| Path             | Contents                                                                |
| ---------------- | ----------------------------------------------------------------------- |
| `apps/web`       | React and Vite app for collections, search, invitations, keys, and chat |
| `apps/server`    | Hono, Better Auth, tRPC, Drizzle, Mastra, and the MCP endpoint          |
| `apps/extension` | WXT browser extension for saving the active tab                         |
| `packages/ui`    | Shared React components and styles                                      |
| `docker`         | Local PostgreSQL and web/server Compose configurations                  |

## Environment Variables

Configure the [server and web environment files](docs/DEVELOPMENT.md#environment) before starting the app.

## Available Scripts

| Command            | Purpose                                       |
| ------------------ | --------------------------------------------- |
| `pnpm dev`         | Starts the workspace apps in development mode |
| `pnpm build`       | Builds the server, web app, and extension     |
| `pnpm check-types` | Runs workspace TypeScript checks              |
| `pnpm lint`        | Runs workspace lint checks                    |
| `pnpm db:up`       | Starts local PostgreSQL in Docker             |
| `pnpm db:migrate`  | Applies Drizzle migrations                    |
| `pnpm db:studio`   | Opens Drizzle Studio                          |

## Database Setup

Use `pnpm db:up` to start the local PostgreSQL container and `pnpm db:migrate` to apply the schema. The [development guide](docs/DEVELOPMENT.md#run-and-verify) covers migration and verification commands.

## Extension Development

See the [extension setup](docs/DEVELOPMENT.md#extension-development) for local configuration, loading the unpacked Chrome extension, and Chrome and Firefox build commands.

## MCP Server Integration

Create a **Dex API Key** in the web app and configure your client to send it in the `X-API-Key` header. See the [MCP reference](docs/API.md#mcp-server-api) for the endpoint, key modes, client configuration, and available tools.

## Self-Hosting

The app Compose configuration runs the web and server containers and needs a reachable PostgreSQL instance. See the [deployment guide](docs/DEVELOPMENT.md#deployment) for the build-time API URL, Google OAuth callback, and migration steps.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development and deployment](docs/DEVELOPMENT.md)
- [API and MCP reference](docs/API.md)
- [Mastra observability and Studio](docs/OBSERVABILITY.md)
- [Pilot and landing-page plan](docs/PILOT.md)

## Contributing

`shrishti` is the active development branch for this work. The checked-in automatic CI, deployment, and migration workflows target `main`.

See the [Contributing Guide](docs/CONTRIBUTING.md) for branch, commit, and review conventions.

## Acknowledgments

Built with love by [SDSLabs](https://sdslabs.co/)

Special thanks to all contributors who have helped make Dex better!

---

<p align="center">
  <sub>Made with TypeScript, React, and lots of coffee</sub>
</p>
