import { userActor, type OperationUserActor } from "~/services/dex/actor";
import { unauthorized } from "~/services/errors";
import { contextUserId } from "../context";

/**
 * Maps the agent's request context (a Mastra tool's execution context) to
 * the user the Dex operation runs as. Falls back to MCP auth info when the
 * tool is served through Mastra's MCP.
 */
export function actorFromContext(context: unknown): OperationUserActor {
  const userId = contextUserId(context);
  if (!userId) throw unauthorized();
  return userActor(userId);
}
