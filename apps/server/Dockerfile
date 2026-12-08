# syntax=docker/dockerfile:1

# ==========================================
# Stage 1: Base - Setup pnpm
# ==========================================
# Debian (glibc), not Alpine (musl): onnxruntime-node, used by the local
# embedding model, ships glibc-only binaries that fail to load on musl.
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
WORKDIR /app
# Install the pnpm version pinned in package.json#packageManager before any
# pnpm command runs; otherwise corepack falls back to the latest release.
COPY package.json ./
RUN corepack enable && corepack install

# ==========================================
# Stage 2: Pruner - Create pruned monorepo
# ==========================================
FROM base AS pruner

# Install turbo globally using pnpm
RUN pnpm add -g turbo

COPY . .
RUN turbo prune @repo/server --docker

# ==========================================
# Stage 3: Installer - Install dependencies
# ==========================================
FROM base AS installer

# Copy pruned monorepo (full includes json + source)
COPY --from=pruner /app/out/full/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

# Install all dependencies for build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

# ==========================================
# Stage 4: Builder - Build the application
# ==========================================
FROM installer AS builder

# Build the app using turbo
RUN pnpm turbo run  build --filter=@repo/server

# ==========================================
# Stage 5: Runner - Production image
# ==========================================
FROM node:22-bookworm-slim AS runner

# Install tini for proper signal handling
RUN apt-get update && \
    apt-get install -y --no-install-recommends tini && \
    rm -rf /var/lib/apt/lists/*

# Create non-root user. The embedding model is cached under its home
# (~/.cache/dex-huggingface); mount a volume there to keep it across restarts.
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs --create-home --home-dir /home/hono hono && \
    mkdir -p /home/hono/.cache/dex-huggingface && \
    chown -R hono:nodejs /home/hono/.cache

WORKDIR /app

# JSON logs at info level (see src/lib/logger.ts)
ENV NODE_ENV=production

# Copy workspace structure for proper module resolution
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

# Copy entire apps/server directory (includes node_modules symlinks created by pnpm)
COPY --from=builder /app/apps/server ./apps/server

# Switch to non-root user
USER hono

# Expose port
EXPOSE 8787

# Health check using /ping endpoint
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD node -e "require('http').get('http://localhost:8787/ping', (r) => r.statusCode === 200 ? process.exit(0) : process.exit(1))"

# Use tini as entrypoint for proper signal handling
ENTRYPOINT ["/usr/bin/tini", "--"]

# Start the server
CMD ["node", "apps/server/dist/index.js"]
