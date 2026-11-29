import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./lib/env";

const app = await createApp();

const port = Number(env.PORT || 8787);

console.log(`Starting app server on http://localhost:${port}`);
serve({
  fetch: app.fetch,
  port,
});
