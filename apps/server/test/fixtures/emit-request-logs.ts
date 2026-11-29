// Emits one app line and one Mastra line from inside a request's log context.
// Used by logger-output.test.ts.
import { createMastraLogger, logger } from "~/lib/logger";
import { runWithLogContext } from "~/lib/log-context";
import { env } from "~/lib/env";

const mastraLogger = createMastraLogger({
  level: env.LOG_LEVEL,
  environment: env.NODE_ENV,
});

await runWithLogContext({ requestId: "req-fixture" }, async () => {
  await Promise.resolve();
  logger.info("app line in request");
  mastraLogger.info("mastra line in request");
});
