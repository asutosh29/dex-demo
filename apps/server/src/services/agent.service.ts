import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import {
  viewCollections,
  addItemToCollection,
  searchItems,
  createCollection,
  getCollectionItems,
  getItemsById,
} from "~/mastra/tools/dex";

const testEcho = createTool({
  id: "test_echo",
  description: "A simple test tool that echoes back your message",
  inputSchema: z.object({
    message: z.string().describe("Message to echo back"),
  }),
  execute: async ({ message }) => {
    return {
      echoedMessage: message,
      timestamp: new Date().toISOString(),
      serverName: "dex-agent-server",
    };
  },
});

export class AgentService {
  getTools() {
    return {
      testEcho,
      viewCollections,
      addItemToCollection,
      searchItems,
      createCollection,
      getCollectionItems,
      getItemsById,
    };
  }
}

export const agentService = new AgentService();
