import { Mastra } from "@mastra/core";
import { dexAgent } from "./agents/dex-agent";
import { env } from "~/lib/env";
import { PostgresStore } from "@mastra/pg";
import { createMastraLogger } from "~/lib/logger";
import { MastraEditor } from "@mastra/editor";
import { chatRoute } from "@mastra/ai-sdk";

export const mastra = new Mastra({
  agents: { dexAgent },
  storage: new PostgresStore({
    id: "pg-storage-test",
    connectionString: env.DB_URL,
  }),
  server: {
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
