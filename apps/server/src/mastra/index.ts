import { Mastra } from "@mastra/core";
import { dexAgent } from "./agents/dex-agent";
import { env } from "~/lib/env";
import { PostgresStoreVNext } from "@mastra/pg";
import { createMastraLogger } from "~/lib/logger";
import { MastraEditor } from "@mastra/editor";
import { createObservability } from "./observability";

export const mastra = new Mastra({
  agents: { dexAgent },
  observability: createObservability(),
  storage: new PostgresStoreVNext({
    id: "dex-storage",
    connectionString: env.DB_URL,
    observability: {
      connectionString: env.OBSERVABILITY_DB_URL ?? env.DB_URL,
      schemaName: "dex_observability",
    },
  }),
  logger: createMastraLogger({
    level: env.LOG_LEVEL,
    environment: env.NODE_ENV,
  }),
  editor: new MastraEditor(),
});
