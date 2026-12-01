import { TRPCClientError } from "@trpc/client";
import type { AppRouter } from "@repo/server/trpc";
import { AI_PROVIDERS, type AiProvider } from "@repo/server/models";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

/** Per-call options read by the global handler (React Query `meta`). */
export type GlobalErrorMeta = {
  /** The call handles its own error; the global handler stays silent. */
  skipGlobalError?: boolean;
};

/** What the global handler does with a failed call. */
export type GlobalErrorAction =
  | { type: "none" }
  | { type: "toast"; message: string }
  | { type: "key-dialog"; provider: AiProvider };

/** A server error reduced to what the handler needs. */
type ServerError = { code: string; message: string; details?: unknown };

/** Domain code for a provider without a stored key; details carry `{ provider }`. */
const AI_KEY_MISSING = "AI_KEY_MISSING";
const INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR";

/**
 * Decides how a failed call is shown: the server's message for errors it
 * meant to send (domain errors and deliberate tRPC errors), a generic
 * message for 500s and requests that never got an answer, and the key
 * dialog when the chosen provider has no stored key.
 *
 * Handles tRPC errors (`error.data.code`) and `/chat` errors, which reach
 * `useChat` as an Error whose message is the `{ error: { code, message } }`
 * response body.
 */
export function resolveGlobalError(
  error: unknown,
  meta?: GlobalErrorMeta,
): GlobalErrorAction {
  if (meta?.skipGlobalError) return { type: "none" };

  const serverError = toServerError(error);
  if (!serverError || serverError.code === INTERNAL_SERVER_ERROR) {
    return { type: "toast", message: GENERIC_ERROR_MESSAGE };
  }
  if (serverError.code === AI_KEY_MISSING) {
    const provider = providerOf(serverError.details);
    if (provider) return { type: "key-dialog", provider };
  }
  return { type: "toast", message: serverError.message };
}

/** The end-of-chat callout for a failed run. */
export type ChatErrorCallout = {
  title: string;
  description: string;
  /** The fix is a model key: link to Settings → Model keys. */
  settingsLink?: boolean;
};

/** Domain codes `/chat` sends for a failed run, before or during the stream. */
const PROVIDER_RATE_LIMITED = "PROVIDER_RATE_LIMITED";
const PROVIDER_ERROR = "PROVIDER_ERROR";
const FREE_ALLOWANCE_EXHAUSTED = "FREE_ALLOWANCE_EXHAUSTED";
const MODEL_UNSUPPORTED = "MODEL_UNSUPPORTED";

const GENERIC_CHAT_ERROR: ChatErrorCallout = {
  title: "Something went wrong",
  description: GENERIC_ERROR_MESSAGE,
};

const NETWORK_CHAT_ERROR: ChatErrorCallout = {
  title: "Network error",
  description:
    "Couldn't reach the server. Check your connection and try again.",
};

/**
 * What the thread shows for a chat run that failed: a short title per kind
 * of failure, with the server's message as the sentence (it is written for
 * users), and a link to the model keys page when a key is the fix. A
 * request that never got an answer is a network error; a 500 or anything
 * unrecognised gets the generic callout.
 */
export function chatErrorCallout(error: unknown): ChatErrorCallout {
  // fetch rejects with a TypeError when the request never got an answer.
  if (error instanceof TypeError) return NETWORK_CHAT_ERROR;

  const serverError = toServerError(error);
  if (!serverError || serverError.code === INTERNAL_SERVER_ERROR) {
    return GENERIC_CHAT_ERROR;
  }
  const description = serverError.message;
  switch (serverError.code) {
    case PROVIDER_RATE_LIMITED:
      return { title: "Rate limit reached", description };
    case PROVIDER_ERROR:
      return { title: "The model provider returned an error", description };
    case FREE_ALLOWANCE_EXHAUSTED:
      return {
        title: "Free messages used up",
        description,
        settingsLink: true,
      };
    case AI_KEY_MISSING:
      return { title: "Model key needed", description, settingsLink: true };
    case MODEL_UNSUPPORTED:
      return { title: "Model not available", description };
    default:
      return { title: GENERIC_CHAT_ERROR.title, description };
  }
}

function toServerError(error: unknown): ServerError | null {
  if (error instanceof TRPCClientError) {
    const { message, data } = error as TRPCClientError<AppRouter>;
    if (!data || data.httpStatus >= 500) return null;
    return { code: data.code, message, details: data.details };
  }
  if (error instanceof Error) return parseChatBody(error.message);
  return null;
}

function parseChatBody(text: string): ServerError | null {
  try {
    const body: unknown = JSON.parse(text);
    if (!isRecord(body) || !isRecord(body.error)) return null;
    const { code, message, details } = body.error;
    if (typeof code !== "string" || typeof message !== "string") return null;
    return { code, message, details };
  } catch {
    return null;
  }
}

function providerOf(details: unknown): AiProvider | null {
  if (!isRecord(details)) return null;
  const { provider } = details;
  return AI_PROVIDERS.find((p) => p === provider) ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
