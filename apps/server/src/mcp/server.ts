import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  getMcpContext,
  runWithMcpContext,
  type McpRequestContext,
} from "./context";
import { Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { mcpAuthMiddleware, type McpContext } from "./middleware";
import { registerDexTools } from "./tools";
import { registerAddItemToCollection } from "./tools/add-item-to-collection";
import { registerCreateCollection } from "./tools/create-collection";
import { registerGetCollectionItems } from "./tools/get-collection-items";
import { registerGetItemsById } from "./tools/get-items-by-id";
import { registerSearchItems } from "./tools/search-items";
import { registerViewCollections } from "./tools/view-collections";
import { McpScope, McpScopes } from "./scopes";
import { logger } from "~/lib/logger";

export const createMcpServer = (
  actor: McpRequestContext["actor"],
): McpServer => {
  const server = new McpServer(
    {
      name: "dex-mcp-server",
      version: "1.0.0",
    },
    {
      capabilities: {
        logging: {},
        tools: {},
      },
    },
  );

  if (actor.type === "oauth") {
    const scopes = new Set(
      McpScopes.filter(
        (scope) => (actor.rootsByScope[scope.id] ?? []).length > 0,
      ).map((scope) => scope.id),
    );
    if (scopes.has(McpScope.ITEMS_SEARCH)) {
      registerSearchItems(server);
    }
    if (scopes.has(McpScope.ITEMS_READ)) {
      registerGetItemsById(server);
      registerGetCollectionItems(server);
    }
    if (scopes.has(McpScope.COLLECTIONS_READ)) {
      registerViewCollections(server);
    }
    if (scopes.has(McpScope.ITEMS_WRITE)) {
      registerAddItemToCollection(server);
    }
    if (scopes.has(McpScope.COLLECTIONS_WRITE)) {
      registerCreateCollection(server);
    }
    return server;
  }

  // Register test echo tool
  server.registerTool(
    "test_echo",
    {
      description: "A simple test tool that echoes back your message",
      inputSchema: {
        message: z.string().describe("Message to echo back"),
      },
    },
    async ({ message }) => {
      // Access the auth context for this request
      const { actor } = getMcpContext();

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              echoedMessage: message,
              timestamp: new Date().toISOString(),
              serverName: "dex-mcp-server",
              actorType: actor.type,
              actorMode: actor.type === "api_key" ? actor.mode : undefined,
            }),
          },
        ],
      };
    },
  );

  // Dex tools: one file per tool in ./tools.
  registerDexTools(server);

  // Commented out bulk addition tool - use add_item_to_collection instead
  // server.registerTool(
  //   "add_items_to_collection",
  //   {
  //     description: "Add items to a specified collection if you have permission",
  //     inputSchema: z.object({
  //       collectionId: z
  //         .string()
  //         .describe("ID of the collection to add items to"),
  //       items: z
  //         .array(z.url().describe("Item URL"))
  //         .describe("List of item URLs to add to the collection"),
  //     }),
  //   },
  //   async ({ collectionId, items }) => {
  //     const { actor } = getMcpContext();

  //     // Check for permissions
  //     const granted = getGrantedCollections(actor);
  //     const hasAccess = granted?.some((c) => c.id === collectionId);

  //     if (!hasAccess) {
  //       return {
  //         content: [
  //           {
  //             type: "text",
  //             text: JSON.stringify({
  //               error:
  //                 "Permission denied: You don't have access to this collection",
  //               collectionId,
  //             }),
  //           },
  //         ],
  //         isError: true,
  //       };
  //     }

  //     // Add items to collection
  //     const results = await Promise.all(
  //       items.map((itemUrl) =>
  //         itemService.createItem(actor.userId, {
  //           url: itemUrl,
  //           collectionId: collectionId,
  //         }),
  //       ),
  //     );

  //     // Filter out null results (failed items)
  //     const successfulItems = results.filter(
  //       (item): item is NonNullable<typeof item> => item !== null,
  //     );
  //     const failedCount = results.length - successfulItems.length;

  //     return {
  //       content: [
  //         {
  //           type: "text",
  //           text: JSON.stringify({
  //             success: true,
  //             addedItems: successfulItems.length,
  //             failedItems: failedCount,
  //             items: successfulItems.map((item) => ({
  //               id: item.id,
  //               title: item.title,
  //               url: item.url,
  //             })),
  //           }),
  //         },
  //       ],
  //     };
  //   },
  // );

  return server;
};

const mcpServer = new Hono<McpContext>();

mcpServer.use("*", mcpAuthMiddleware);

mcpServer.all("/", async (c) => {
  try {
    // Get actor from context (set by middleware)
    const actor = c.get("actor");

    // Create fresh server and transport for this request (stateless pattern)
    const server = createMcpServer(actor);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    // Connect server to transport (only once per request)
    await server.connect(transport);

    // Handle request with auth context available via AsyncLocalStorage
    const response = await runWithMcpContext({ actor }, async () => {
      return await transport.handleRequest(c.req.raw);
    });

    return response;
  } catch (e) {
    logger.error({ err: e }, "MCP request failed");
    return c.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      },
      { status: 500 },
    );
  }
});

export { mcpServer };
