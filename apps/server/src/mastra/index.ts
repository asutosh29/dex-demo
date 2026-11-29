import { Mastra } from "@mastra/core";
import { dexAgent } from "./agents/dex-agent";
import { env } from "~/lib/env";
import { PostgresStoreVNext } from "@mastra/pg";
import { createMastraLogger } from "~/lib/logger";
import { MastraEditor } from "@mastra/editor";
import { chatRoute } from "@mastra/ai-sdk";
import { createObservability } from "./observability";
import { createMastraAdminAuth } from "./admin-auth";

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
  server: {
    auth: createMastraAdminAuth(env.MASTRA_ADMIN_PASSWORD),
    apiRoutes: [
      chatRoute({
        version: "v6",
        path: "/chat",
        agent: "dex-agent",
        defaultOptions: {},
        sendReasoning: true,
        sendSources: true,
        sendStart: true,
        sendFinish: true,
      }),
    ],
  },
  logger: createMastraLogger({
    level: env.LOG_LEVEL,
    environment: env.NODE_ENV,
  }),
  editor: new MastraEditor(),
});
