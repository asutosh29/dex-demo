import { describe, expect, it } from "vitest";
import { TRPCClientError } from "@trpc/client";
import type { AppRouter } from "@repo/server/trpc";
import {
  chatErrorCallout,
  GENERIC_ERROR_MESSAGE,
  resolveGlobalError,
} from "./errors";

const trpcError = (
  message: string,
  data: { code: string; httpStatus: number; details?: unknown },
) =>
  TRPCClientError.from<AppRouter>({
    error: { message, code: -32000, data },
  });

describe("resolveGlobalError", () => {
  it("toasts the server's message for a domain error", () => {
    const error = trpcError("You don't have access to this collection", {
      code: "FORBIDDEN",
      httpStatus: 403,
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: "You don't have access to this collection",
    });
  });

  it("toasts a generic message for an internal server error", () => {
    const error = trpcError("Internal server error", {
      code: "INTERNAL_SERVER_ERROR",
      httpStatus: 500,
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it("toasts a generic message when the request never reached the server", () => {
    const error = TRPCClientError.from(new TypeError("Failed to fetch"));

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it("does nothing for a call that opted out with skipGlobalError", () => {
    const error = trpcError("Collection not found", {
      code: "COLLECTION_NOT_FOUND",
      httpStatus: 404,
    });

    expect(resolveGlobalError(error, { skipGlobalError: true })).toEqual({
      type: "none",
    });
  });

  it("opens the key dialog for the provider when its AI key is missing", () => {
    const error = trpcError("No API key stored for Anthropic", {
      code: "AI_KEY_MISSING",
      httpStatus: 400,
      details: { provider: "anthropic" },
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "key-dialog",
      provider: "anthropic",
    });
  });
});

/** `/chat` failures reach `useChat` as an Error whose message is the body. */
const chatError = (body: unknown) => new Error(JSON.stringify(body));

describe("resolveGlobalError for chat responses", () => {
  it("opens the key dialog when /chat reports a missing key", () => {
    const error = chatError({
      error: {
        code: "AI_KEY_MISSING",
        message: "No API key stored for OpenAI",
        details: { provider: "openai" },
      },
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "key-dialog",
      provider: "openai",
    });
  });

  it("toasts the message of any other /chat domain error", () => {
    const error = chatError({
      error: {
        code: "FREE_ALLOWANCE_EXHAUSTED",
        message: "You've used your 3 free messages.",
      },
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: "You've used your 3 free messages.",
    });
  });

  it("toasts a generic message for a /chat internal error", () => {
    const error = chatError({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it("falls back to a key-missing toast for an unknown provider", () => {
    const error = chatError({
      error: {
        code: "AI_KEY_MISSING",
        message: "No API key stored",
        details: { provider: "not-a-provider" },
      },
    });

    expect(resolveGlobalError(error)).toEqual({
      type: "toast",
      message: "No API key stored",
    });
  });
});

describe("chatErrorCallout", () => {
  const serverMessage = (code: string, message: string) =>
    chatErrorCallout(chatError({ error: { code, message } }));

  it("titles a provider rate limit and keeps the server's sentence", () => {
    expect(
      serverMessage(
        "PROVIDER_RATE_LIMITED",
        "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
      ),
    ).toEqual({
      title: "Rate limit reached",
      description:
        "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
    });
  });

  it("titles a provider error and keeps the server's sentence", () => {
    expect(
      serverMessage(
        "PROVIDER_ERROR",
        "The model provider returned an error. Try again or switch model.",
      ),
    ).toEqual({
      title: "The model provider returned an error",
      description:
        "The model provider returned an error. Try again or switch model.",
    });
  });

  it("links to the model keys page when the free messages are used up", () => {
    expect(
      serverMessage(
        "FREE_ALLOWANCE_EXHAUSTED",
        "You've used your 3 free messages. Add an API key from any supported provider to keep chatting.",
      ),
    ).toEqual({
      title: "Free messages used up",
      description:
        "You've used your 3 free messages. Add an API key from any supported provider to keep chatting.",
      settingsLink: true,
    });
  });

  it("links to the model keys page when the provider's key is missing", () => {
    const callout = chatErrorCallout(
      chatError({
        error: {
          code: "AI_KEY_MISSING",
          message: "Add an API key for groq to chat with this model",
          details: { provider: "groq" },
        },
      }),
    );

    expect(callout).toEqual({
      title: "Model key needed",
      description: "Add an API key for groq to chat with this model",
      settingsLink: true,
    });
  });

  it("titles an unsupported model", () => {
    expect(
      serverMessage("MODEL_UNSUPPORTED", "This model is not supported"),
    ).toEqual({
      title: "Model not available",
      description: "This model is not supported",
    });
  });

  it("keeps the server's sentence under the generic title for other domain errors", () => {
    expect(serverMessage("INVALID_INPUT", "Invalid request body")).toEqual({
      title: "Something went wrong",
      description: "Invalid request body",
    });
  });

  it("shows a network error when the request never got an answer", () => {
    expect(chatErrorCallout(new TypeError("Failed to fetch"))).toEqual({
      title: "Network error",
      description:
        "Couldn't reach the server. Check your connection and try again.",
    });
  });

  it("shows the generic callout for an internal error or an unreadable failure", () => {
    const generic = {
      title: "Something went wrong",
      description: GENERIC_ERROR_MESSAGE,
    };

    expect(
      serverMessage("INTERNAL_SERVER_ERROR", "Internal server error"),
    ).toEqual(generic);
    expect(chatErrorCallout(new Error("Bad Gateway"))).toEqual(generic);
    expect(chatErrorCallout("boom")).toEqual(generic);
  });
});
