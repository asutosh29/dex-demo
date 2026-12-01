import { DomainError } from "~/services/errors/domain-error";
import { FREE_PROMPT_LIMIT, FREE_WEB_CALL_LIMIT } from "./limits";

export type FreeAllowanceErrorDetails = {
  /** A keyless user has used every free prompt. */
  FREE_ALLOWANCE_EXHAUSTED: undefined;
  /** A free-tier run has used every server-funded web call. */
  FREE_WEB_CALLS_EXHAUSTED: undefined;
};

export const freeAllowanceExhausted =
  (): DomainError<"FREE_ALLOWANCE_EXHAUSTED"> =>
    new DomainError(
      "rate_limited",
      "FREE_ALLOWANCE_EXHAUSTED",
      `You've used your ${FREE_PROMPT_LIMIT} free messages. Add an API key from any supported provider to keep chatting.`,
    );

/** Tells the agent to stop using web tools and answer without them. */
export const freeWebCallsExhausted =
  (): DomainError<"FREE_WEB_CALLS_EXHAUSTED"> =>
    new DomainError(
      "rate_limited",
      "FREE_WEB_CALLS_EXHAUSTED",
      `Web search is no longer available on the free tier (all ${FREE_WEB_CALL_LIMIT} free web calls are used). Do not call web tools again. Answer without web results, and tell the user your answer does not use fresh web results.`,
    );
