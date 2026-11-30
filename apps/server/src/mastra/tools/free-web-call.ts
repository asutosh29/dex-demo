import { FREE_WEB_CALL_LIMIT } from "~/constants/models";
import type { ToolError } from "~/services/dex/result";
import { freeAllowanceService } from "~/services/free-allowance.service";

type ToolContext = { requestContext?: { get(key: string): unknown } };

/** The refusal a web tool returns once a free-tier user's web calls are used up. */
export const webCallsExhausted = (): ToolError => ({
  error: {
    code: "FREE_WEB_CALLS_EXHAUSTED",
    message: `Web search is no longer available on the free tier (all ${FREE_WEB_CALL_LIMIT} free web calls are used). Do not call web tools again. Answer without web results, and tell the user your answer does not use fresh web results.`,
  },
});

/**
 * Takes one server-funded web call when the chat route marked the run as
 * free-tier. Returns the tool error once the cap is reached, else null.
 * Runs on the user's own key are never counted.
 */
export async function takeFreeWebCall(
  context: unknown,
): Promise<ToolError | null> {
  const requestContext = (context as ToolContext | undefined)?.requestContext;
  if (requestContext?.get("freeTier") !== true) return null;
  const userId = requestContext.get("userId") as string | undefined;
  if (!userId || !(await freeAllowanceService.consumeWebCall(userId))) {
    return webCallsExhausted();
  }
  return null;
}
