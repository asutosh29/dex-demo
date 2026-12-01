import { describe, expect, it } from "vitest";
import { TRPCClientError } from "@trpc/client";
import type { AppRouter } from "@repo/server/trpc";
import {
  chatErrorMessage,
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

describe("chatErrorMessage", () => {
  it("shows the server's message for a failed run, e.g. a rate limit", () => {
    const error = chatError({
      error: {
        code: "PROVIDER_RATE_LIMITED",
        message:
          "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
      },
    });

    expect(chatErrorMessage(error)).toBe(
      "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
    );
  });

  it("shows a generic message for an internal error or no server answer", () => {
    const internal = chatError({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });

    expect(chatErrorMessage(internal)).toBe(GENERIC_ERROR_MESSAGE);
    expect(chatErrorMessage(new TypeError("Failed to fetch"))).toBe(
      GENERIC_ERROR_MESSAGE,
    );
  });
});
