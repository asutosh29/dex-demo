import { AsyncLocalStorage } from "async_hooks";
import type { ApiKeyActor } from "~/services/rbac";

import type { ScopedReadActor } from "~/services/dex/actor";

export interface McpRequestContext {
  actor: ApiKeyActor | ScopedReadActor;
}

// AsyncLocalStorage maintains request-scoped context across async calls
// This is the standard Node.js pattern for request context in async applications
const mcpContextStorage = new AsyncLocalStorage<McpRequestContext>();

/**
 * Get the current request's auth context
 * @throws Error if called outside of a request context
 */
export const getMcpContext = (): McpRequestContext => {
  const context = mcpContextStorage.getStore();
  if (!context) {
    throw new Error(
      "MCP context not found - must be called within request scope",
    );
  }
  return context;
};

export function getMcpApiKeyActor(): ApiKeyActor {
  const { actor } = getMcpContext();
  if (actor.type !== "api_key")
    throw new Error("This tool requires an API key");
  return actor;
}

/**
 * Run a function with MCP request context available
 * Used by the HTTP handler to set context for the request
 */
export const runWithMcpContext = <T>(
  context: McpRequestContext,
  fn: () => Promise<T>,
): Promise<T> => {
  return mcpContextStorage.run(context, fn);
};
