import { Hono } from "hono";
import { trpcServer } from "@hono/trpc-server";
import { auth } from "~/lib/auth";
import { appCors } from "./lib/cors";
import { appRouter, createContext } from "~/trpc";
import { mcpServer } from "~/mcp/server";
import { env } from "./lib/env";
import {
  parseApprovalEvents,
  waitlistService,
} from "~/services/waitlist.service";
import { HonoBindings, HonoVariables, MastraServer } from "@mastra/hono";
import { mastra } from "~/mastra";
import type { Logger } from "pino";
import { logger as defaultLogger } from "~/lib/logger";
import { requestLogging } from "~/lib/request-logger";
import { mountChat } from "~/chat";
import { rejectQueryToken } from "~/mastra/admin-auth";
import { MASTRA_API_PREFIX } from "~/constants/routes";
import { logTRPCError } from "~/trpc/errors";
import { handleHttpError } from "~/lib/http-errors";
import { invalidInput, unauthorized } from "~/services/errors";

export interface CreateAppOptions {
  /** Root logger for request logging (tests inject a capturing logger). */
  logger?: Logger;
}

export type App = Hono<{ Bindings: HonoBindings; Variables: HonoVariables }>;

/**
 * Builds the fully configured Hono app (Mastra, tRPC, auth, MCP and plain
 * routes) without listening. Tests call `app.fetch` on the result directly.
 */
export async function createApp({
  logger = defaultLogger,
}: CreateAppOptions = {}): Promise<App> {
  const app: App = new Hono();
  app.onError(handleHttpError(logger));
  app.use("*", ...requestLogging(logger));
  const mastraServer = new MastraServer({
    app,
    mastra,
    prefix: MASTRA_API_PREFIX,
  });
  mastraServer.registerContextMiddleware();
  app.use("*", appCors);
  app.use(MASTRA_API_PREFIX, rejectQueryToken);
  app.use(`${MASTRA_API_PREFIX}/*`, rejectQueryToken);

  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // tRPC endpoint
  app.use(
    "/api/trpc/*",
    trpcServer({
      router: appRouter,
      createContext,
      onError: logTRPCError(logger),
    }),
  );

  mountChat(app);

  await mastraServer.registerCustomApiRoutes();
  // Mastra's built-in API is admin-only; without an admin password it is not
  // served at all.
  if (env.MASTRA_ADMIN_PASSWORD) await mastraServer.registerRoutes();

  app.get("/", (c) => {
    return c.text("Hello Hono!");
  });

  app.get("/ping", (c) => {
    return c.text("pong");
  });

  // Strict allowlisted media proxy for X/Twitter videos (video.twimg.com blocks
  // third-party Referer headers with 403, and <video> cannot omit Referer per-tag).
  const ALLOWED_MEDIA_PROXY_HOSTS = new Set(["video.twimg.com"]);
  app.get("/api/media/proxy", async (c) => {
    const rawUrl = c.req.query("url");
    if (!rawUrl) {
      throw invalidInput("Missing url query parameter");
    }

    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      throw invalidInput("Invalid media URL");
    }

    if (
      target.protocol !== "https:" ||
      !ALLOWED_MEDIA_PROXY_HOSTS.has(target.hostname)
    ) {
      throw invalidInput("Media host is not allowed");
    }

    const upstreamHeaders = new Headers();
    const range = c.req.header("range");
    if (range) {
      upstreamHeaders.set("range", range);
    }

    const upstream = await fetch(target.toString(), {
      headers: upstreamHeaders,
      redirect: "follow",
    });

    const responseHeaders = new Headers();
    for (const header of [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges",
      "etag",
      "last-modified",
    ]) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders.set(header, value);
    }
    responseHeaders.set("cache-control", "public, max-age=86400");
    responseHeaders.set("cross-origin-resource-policy", "cross-origin");

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  });

  // MCP endpoint
  app.route("/mcp", mcpServer);

  // waitlist approval endpoint (Grist webhook); failures go through onError
  app.post("/waitlist/approve", async (c) => {
    const token = env.GRIST_AUTH_TOKEN;
    if (!token || c.req.header("Authorization") !== token) {
      throw unauthorized("Invalid webhook token");
    }
    const body = await c.req.json().catch(() => {
      throw invalidInput("Request body must be valid JSON");
    });
    const result = await waitlistService.processApprovals(
      parseApprovalEvents(body),
    );
    return c.json(result);
  });

  return app;
}
