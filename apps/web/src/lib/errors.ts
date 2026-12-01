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

/**
 * The text shown in the thread for a chat run that failed: the server's
 * message for an error it meant to send (a rate limit, a provider error, a
 * missing key), else a generic message.
 */
export function chatErrorMessage(error: unknown): string {
  const serverError = toServerError(error);
  return serverError && serverError.code !== INTERNAL_SERVER_ERROR
    ? serverError.message
    : GENERIC_ERROR_MESSAGE;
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
