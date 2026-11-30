import { userActor } from "~/services/dex/actor";
import { unauthorized } from "~/services/errors";

type ToolContext = {
  requestContext?: { get(key: string): unknown };
  mcp?: { extra?: { authInfo?: { userId?: string } } };
};

/**
 * Maps the agent's request context (a Mastra tool's execution context) to
 * the user the Dex operation runs as. Falls back to MCP auth info when the
 * tool is served through Mastra's MCP.
 */
export function actorFromContext(context: unknown) {
  const ctx = context as ToolContext | undefined;
  const userId =
    (ctx?.requestContext?.get("userId") as string | undefined) ??
    ctx?.mcp?.extra?.authInfo?.userId;
  if (!userId) throw unauthorized();
  return userActor(userId);
}
