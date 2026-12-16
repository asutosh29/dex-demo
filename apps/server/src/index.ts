import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./lib/env";
import { logger } from "~/lib/logger";
import { embeddingService } from "~/services/search/embedding.service";

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "unhandled promise rejection");
});

const app = await createApp();

const port = Number(env.PORT || 8787);

logger.info({ port }, "app server started");
serve({
  fetch: app.fetch,
  port,
});

// Preload the local embedding model in the background so the first user request
// doesn't stall and any setup/download failure surfaces immediately as a warning.
void embeddingService.warmup();
