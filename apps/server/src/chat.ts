import type { Hono } from "hono";
import type { HonoBindings, HonoVariables } from "@mastra/hono";
import { auth } from "~/lib/auth";
import { setLogUserId } from "~/lib/log-context";

type ChatApp = Hono<{ Bindings: HonoBindings; Variables: HonoVariables }>;

/**
 * Mounts the `/chat/*` request-context middleware: model/provider from the
 * body plus the signed-in user from the session. Must be mounted before the
 * Mastra routes are registered so the context is populated for the agent.
 */
export function mountChat(app: ChatApp) {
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
}
