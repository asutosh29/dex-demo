import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./lib/env";
import { logger } from "~/lib/logger";

const app = await createApp();

const port = Number(env.PORT || 8787);

logger.info({ port }, "app server started");
serve({
  fetch: app.fetch,
  port,
});
