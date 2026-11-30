import { FREE_PROMPT_LIMIT } from "~/constants/models";
import { DomainError } from "~/services/errors/domain-error";

export type ChatErrorDetails = {
  /** The user has no stored key for the selected provider. */
  AI_KEY_MISSING: { provider: string };
  /** The provider/model pair is not in the supported catalogue. */
  MODEL_UNSUPPORTED: { provider: string; model: string };
  /** A keyless user has used every free prompt. */
  FREE_ALLOWANCE_EXHAUSTED: undefined;
};

export type ChatErrorCode = keyof ChatErrorDetails;

export const aiKeyMissing = (provider: string) =>
  new DomainError(
    "invalid",
    "AI_KEY_MISSING",
    `Add an API key for ${provider} to chat with this model`,
    { details: { provider } },
  );

export const modelUnsupported = (provider: string, model: string) =>
  new DomainError(
    "invalid",
    "MODEL_UNSUPPORTED",
    "This model is not supported",
    { details: { provider, model } },
  );

export const freeAllowanceExhausted = () =>
  new DomainError(
    "rate_limited",
    "FREE_ALLOWANCE_EXHAUSTED",
    `You've used your ${FREE_PROMPT_LIMIT} free messages. Add an API key from any supported provider to keep chatting.`,
  );
