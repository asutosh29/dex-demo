import type { OperationActor } from "~/services/dex/actor";
import {
  payloadOf,
  runTool,
  type OperationResult,
  type ToolError,
} from "~/services/dex/result";
import { actorFromContext } from "./actor";

/**
 * Runs a Dex operation for the agent through the shared tool wrapper, as the
 * user in the tool's execution context. Refusals come back as the tool's
 * output (`{ error: { code, message } }`) so the model can act on them.
 */
export async function runAgentTool<R extends OperationResult<unknown>>(
  tool: string,
  context: unknown,
  operation: (actor: OperationActor) => Promise<R>,
): Promise<Extract<R, { ok: true }>["data"] | ToolError> {
  return payloadOf(
    await runTool(tool, () => operation(actorFromContext(context))),
  );
}
