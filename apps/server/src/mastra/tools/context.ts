/**
 * The parts of a Mastra tool's execution context our tools read: the chat
 * route's request context and, when a tool is served through Mastra's MCP,
 * the MCP auth info.
 */
export type ToolContext = {
  requestContext?: { get(key: string): unknown };
  mcp?: { extra?: { authInfo?: { userId?: string } } };
};

/** A tool's execution context (typed `unknown` by callers) as a ToolContext. */
export function toolContext(context: unknown): ToolContext | undefined {
  return context as ToolContext | undefined;
}

/**
 * The user a tool runs for: the request context's `userId`, falling back to
 * MCP auth info. `undefined` when neither is set.
 */
export function contextUserId(context: unknown): string | undefined {
  const ctx = toolContext(context);
  return (
    (ctx?.requestContext?.get("userId") as string | undefined) ??
    ctx?.mcp?.extra?.authInfo?.userId
  );
}
