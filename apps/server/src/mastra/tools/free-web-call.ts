import { toToolError, type ToolError } from "~/services/dex/result";
import { freeWebCallsExhausted } from "~/services/free-allowance/errors";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { contextUserId, toolContext } from "./context";

/**
 * Takes one server-funded web call when the chat route marked the run as
 * free-tier. Returns the tool error once the cap is reached, else null.
 * Runs on the user's own key are never counted.
 */
export async function takeFreeWebCall(
  context: unknown,
): Promise<ToolError | null> {
  if (toolContext(context)?.requestContext?.get("freeTier") !== true) {
    return null;
  }
  const userId = contextUserId(context);
  if (!userId || !(await freeAllowanceService.consumeWebCall(userId))) {
    return toToolError(freeWebCallsExhausted());
  }
  return null;
}
