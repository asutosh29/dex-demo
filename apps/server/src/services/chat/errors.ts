import { APICallError, RetryError } from "ai";
import { DomainError } from "~/services/errors/domain-error";

export type ChatErrorDetails = {
  /** The user has no stored key for the selected provider. */
  AI_KEY_MISSING: { provider: string };
  /** The provider/model pair is not in the supported catalogue. */
  MODEL_UNSUPPORTED: { provider: string; model: string };
  /** The model provider answered a model call with 429. */
  PROVIDER_RATE_LIMITED: undefined;
  /** The model provider answered a model call with another error. */
  PROVIDER_ERROR: undefined;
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

export const providerRateLimited = (
  cause?: unknown,
): DomainError<"PROVIDER_RATE_LIMITED"> =>
  new DomainError(
    "rate_limited",
    "PROVIDER_RATE_LIMITED",
    "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
    { cause },
  );

export const providerError = (cause?: unknown): DomainError<"PROVIDER_ERROR"> =>
  new DomainError(
    "upstream",
    "PROVIDER_ERROR",
    "The model provider returned an error. Try again or switch model.",
    { cause },
  );

/**
 * The domain error for a failed model call: a provider API error, also when
 * the AI SDK gave up retrying it or it is another error's cause. A 429 is
 * PROVIDER_RATE_LIMITED, any other status PROVIDER_ERROR; the provider's own
 * message and body stay in `cause`, never in the message. Anything else is
 * not a provider failure: `undefined`.
 */
export function fromProviderFailure(
  error: unknown,
): DomainError<"PROVIDER_RATE_LIMITED" | "PROVIDER_ERROR"> | undefined {
  let current = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (APICallError.isInstance(current)) {
      return current.statusCode === 429
        ? providerRateLimited(error)
        : providerError(error);
    }
    current = RetryError.isInstance(current)
      ? current.lastError
      : current instanceof Error
        ? current.cause
        : undefined;
  }
  return undefined;
}
