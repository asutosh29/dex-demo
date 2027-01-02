import { Hono } from "hono";
import { trpcServer } from "@hono/trpc-server";
import { auth } from "~/lib/auth";
import { appCors } from "./lib/cors";
import { appRouter, createContext } from "~/trpc";
import { mcpServer } from "~/mcp/server";
import { workosConnect } from "~/mcp/workos-connect";
import { protectedResourcePath } from "~/mcp/middleware";
import { getWorkosMcpConfig } from "~/lib/workos-mcp";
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

  // MCP endpoint
  app.route("/mcp", mcpServer);
  app.route("/", workosConnect);
  app.get(protectedResourcePath, (c) => {
    const workosMcp = getWorkosMcpConfig();
    if (!workosMcp) return c.notFound();
    c.header("Access-Control-Allow-Origin", "*");
    return c.json({
      resource: workosMcp.resource,
      authorization_servers: [workosMcp.issuer],
      bearer_methods_supported: ["header"],
    });
  });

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
