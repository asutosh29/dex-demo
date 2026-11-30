import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { App } from "~/app";
import { createSignedInUser } from "./auth";
import { trpcMutation } from "./trpc";

export const CHAT_PROVIDER = "groq";
export const CHAT_MODEL = "groq/openai/gpt-oss-120b";
export const CHAT_PROVIDER_KEY = "gsk_test_not_a_real_key";

/** Signs a user in and stores their key for the supported model's provider. */
export async function signedInUserWithKey(
  app: App,
  overrides: { name?: string } = {},
) {
  const { user, headers } = await createSignedInUser(overrides);
  await trpcMutation(app, headers, "aiKeys.store", {
    provider: CHAT_PROVIDER,
    key: CHAT_PROVIDER_KEY,
  });
  return { user, headers };
}

/** A single user message in the AI SDK v6 UI message shape. */
export function userMessage(text: string) {
  return { id: randomUUID(), role: "user", parts: [{ type: "text", text }] };
}

/** Posts a raw body (object, or a string sent as-is) to the chat endpoint. */
export async function postChat(app: App, headers: Headers, body: unknown) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request("http://localhost/chat", {
      method: "POST",
      headers: h,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.text() };
}

/** Sends one user message to the chat endpoint, shaped like the web client. */
export async function sendChat(
  app: App,
  headers: Headers,
  text: string,
  { threadId = randomUUID() }: { threadId?: string } = {},
) {
  return postChat(app, headers, {
    messages: [userMessage(text)],
    threadId,
    provider: CHAT_PROVIDER,
    model: CHAT_MODEL,
  });
}

type StreamChunk = {
  type: string;
  toolCallId?: string;
  output?: unknown;
  errorText?: string;
};

function streamChunks(body: string): StreamChunk[] {
  return body
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .filter((data) => data.startsWith("{"))
    .map((data) => JSON.parse(data) as StreamChunk);
}

/**
 * Returns the error text the agent streamed for the tool call `toolCallId`
 * (a tool that threw). Fails if the tool didn't error.
 */
export function toolError(body: string, toolCallId = "call-1"): string {
  const error = streamChunks(body).find(
    (c) => c.toolCallId === toolCallId && c.type === "tool-output-error",
  );
  expect(error, `no tool error in stream: ${body}`).toBeDefined();
  return error!.errorText ?? "";
}

/**
 * The streamed error parts, with each `errorText` parsed as JSON (the chat
 * endpoint sends `{ error: { code, message, details? } }`).
 */
export function streamErrors(body: string): unknown[] {
  return streamChunks(body)
    .filter((c) => c.type === "error")
    .map((c) => JSON.parse(c.errorText!));
}

/**
 * Returns the output the agent streamed for the tool call `toolCallId`
 * (the mock model's default is "call-1"). Fails if the tool errored.
 */
export function toolOutput<T = Record<string, unknown>>(
  body: string,
  toolCallId = "call-1",
): T {
  const chunks = streamChunks(body).filter((c) => c.toolCallId === toolCallId);
  const error = chunks.find((c) => c.type === "tool-output-error");
  expect(error?.errorText, "tool must not error").toBeUndefined();
  const output = chunks.find((c) => c.type === "tool-output-available");
  expect(output, `no tool output in stream: ${body}`).toBeDefined();
  return output!.output as T;
}
