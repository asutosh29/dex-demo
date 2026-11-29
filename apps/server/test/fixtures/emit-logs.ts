// Emits one line from the app logger and one from the Mastra logger, configured
// from the real env (NODE_ENV / LOG_LEVEL). Used by logger-output.test.ts.
import { createMastraLogger, logger } from "~/lib/logger";
import { env } from "~/lib/env";

logger.info({ apiKey: "app-secret", ok: true }, "app line");
createMastraLogger({ level: env.LOG_LEVEL, environment: env.NODE_ENV }).info(
  "mastra line",
  { nested: { key: "mastra-secret" } },
);
logger.debug("app debug line");
