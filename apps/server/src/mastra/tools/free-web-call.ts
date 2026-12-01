import { toToolError, type ToolError } from "~/services/dex/result";
import { freeWebCallsExhausted } from "~/services/free-allowance/errors";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { contextUserId, toolContext } from "./context";

/** Request-context key the chat route sets for runs with no web-call cap. */
export const FREE_WEB_UNLIMITED_KEY = "freeWebUnlimited";

/**
 * Takes one server-funded web call when the chat route marked the run as
 * free-tier (never capped for FREE_UNLIMITED_EMAILS). Returns the tool error once the cap is reached, else null.
 * Runs on the user's own key are never counted.
 */
export async function takeFreeWebCall(
  context: unknown,
): Promise<ToolError | null> {
  const requestContext = toolContext(context)?.requestContext;
  if (
    requestContext?.get("freeTier") !== true ||
    requestContext.get(FREE_WEB_UNLIMITED_KEY) === true
  ) {
    return null;
  }
  const userId = contextUserId(context);
  if (!userId || !(await freeAllowanceService.consumeWebCall(userId))) {
    return toToolError(freeWebCallsExhausted());
  }
  return null;
}
