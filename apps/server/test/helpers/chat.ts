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

/** Sends one user message to the chat endpoint, shaped like the web client. */
export async function sendChat(
  app: App,
  headers: Headers,
  userId: string,
  text: string,
) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request("http://localhost/chat", {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        messages: [
          { id: randomUUID(), role: "user", parts: [{ type: "text", text }] },
        ],
        memory: { thread: randomUUID(), resource: userId },
        data: { provider: CHAT_PROVIDER, model: CHAT_MODEL },
      }),
    }),
  );
  return { status: res.status, body: await res.text() };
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
