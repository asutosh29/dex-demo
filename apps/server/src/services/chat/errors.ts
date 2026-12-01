import { DomainError } from "~/services/errors/domain-error";

export type ChatErrorDetails = {
  /** The user has no stored key for the selected provider. */
  AI_KEY_MISSING: { provider: string };
  /** The provider/model pair is not in the supported catalogue. */
  MODEL_UNSUPPORTED: { provider: string; model: string };
};

export const aiKeyMissing = (provider: string): DomainError<"AI_KEY_MISSING"> =>
  new DomainError(
    "invalid",
    "AI_KEY_MISSING",
    `Add an API key for ${provider} to chat with this model`,
    { details: { provider } },
  );

export const modelUnsupported = (
  provider: string,
  model: string,
): DomainError<"MODEL_UNSUPPORTED"> =>
  new DomainError(
    "invalid",
    "MODEL_UNSUPPORTED",
    "This model is not supported",
    { details: { provider, model } },
  );
