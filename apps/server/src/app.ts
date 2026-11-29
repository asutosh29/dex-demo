import { Hono } from "hono";
import { cors } from "hono/cors";
import { trpcServer } from "@hono/trpc-server";
import { auth } from "~/lib/auth";
import { trustedOrigins } from "./lib/constants";
import { appRouter, createContext } from "~/trpc";
import { mcpServer } from "~/mcp/server";
import { env } from "./lib/env";
import { waitlistService } from "~/services/waitlist.service";
import { HonoBindings, HonoVariables, MastraServer } from "@mastra/hono";
import { mastra } from "~/mastra";
import type { Logger } from "pino";
import { logger as defaultLogger } from "~/lib/logger";
import { requestLogging } from "~/lib/request-logger";
import { setLogUserId } from "~/lib/log-context";

export interface CreateAppOptions {
  /** Root logger for request logging (tests inject a capturing logger). */
  logger?: Logger;
}

/**
 * Builds the fully configured Hono app (Mastra, tRPC, auth, MCP and plain
 * routes) without listening. Tests call `app.fetch` on the result directly.
 */
export async function createApp({
  logger = defaultLogger,
}: CreateAppOptions = {}) {
  const app = new Hono<{ Bindings: HonoBindings; Variables: HonoVariables }>();
  app.use("*", ...requestLogging(logger));
  const mastraServer = new MastraServer({ app, mastra, prefix: "/mastra" });
  mastraServer.registerContextMiddleware();
  /*
   ** Headers
   * x-mastra-dev-playground: Sent by Mastra Studio to enable dev playground
   */
  app.use(
    "*",
    cors({
      origin: trustedOrigins,
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-API-Key",
        "x-mastra-dev-playground",
      ],
      credentials: true,
    }),
  );

  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // tRPC endpoint
  app.use(
    "/api/trpc/*",
    trpcServer({
      router: appRouter,
      createContext,
    }),
  );

  app.use("/chat/*", async (c, next) => {
    const requestContext = c.get("requestContext");
    const body = await c.req.json();
    requestContext.set("model", body.data.model);
    requestContext.set("provider", body.data.provider);

    // Uses better auth to get the userId and makes it available in the context
    const authContext = await auth.api.getSession({
      headers: c.req.raw.headers,
    });
    requestContext.set("userContext", authContext?.user);
    requestContext.set("userName", authContext?.user?.name);
    requestContext.set("userId", authContext?.user?.id);
    setLogUserId(authContext?.user?.id);

    c.get("logger").debug(
      { provider: body.data.provider, model: body.data.model },
      "chat request",
    );
    await next();
  });

  mastraServer.registerCustomApiRoutes();
  await mastraServer.registerRoutes();

  app.get("/", (c) => {
    return c.text("Hello Hono!");
  });

  app.get("/ping", (c) => {
    return c.text("pong");
  });

  // MCP endpoint
  app.route("/mcp", mcpServer);

  // waitlist approval endpoint
  app.post("/waitlist/approve", async (c) => {
    const authorizationHeader = c.req.header("Authorization");
    if (authorizationHeader !== env.GRIST_AUTH_TOKEN)
      return c.json({ error: "Unauthorized" }, 401);

    try {
      const approveEvents = await c.req.json();
      const result = await waitlistService.processApprovals(approveEvents);
      return c.json(result);
    } catch (error) {
      c.get("logger").error(
        { err: error },
        "error processing waitlist approvals",
      );
      const message =
        error instanceof Error ? error.message : "Internal Server Error";

      if (message.includes("not found")) {
        return c.json({ error: message }, 404);
      }
      if (message.includes("required")) {
        return c.json({ error: message }, 400);
      }

      return c.json({ error: message }, 500);
    }
  });

  return app;
}

export type App = Awaited<ReturnType<typeof createApp>>;
