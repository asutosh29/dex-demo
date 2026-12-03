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
export async function postChat(
  app: App,
  headers: Headers,
  body: unknown,
  signal?: AbortSignal,
) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request("http://localhost/chat", {
      method: "POST",
      headers: h,
      signal,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.text() };
}

/**
 * Starts a chat request shaped like the web client's and returns the live
 * response without reading it. Aborting `signal` is the client going away.
 */
export async function openChat(
  app: App,
  headers: Headers,
  text: string,
  {
    threadId = randomUUID(),
    signal,
  }: { threadId?: string; signal?: AbortSignal } = {},
) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  return app.fetch(
    new Request("http://localhost/chat", {
      method: "POST",
      headers: h,
      signal,
      body: JSON.stringify({
        messages: [userMessage(text)],
        threadId,
        provider: CHAT_PROVIDER,
        model: CHAT_MODEL,
      }),
    }),
  );
}

/**
 * Reads stream parts from a chat response body until one matches `match`
 * and returns it, or returns undefined when the stream ends or `timeoutMs`
 * passes first. The body is left open for the caller.
 */
export async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  match: (chunk: Record<string, unknown>) => boolean,
  timeoutMs: number,
): Promise<Record<string, unknown> | undefined> {
  const decoder = new TextDecoder();
  const deadline = Date.now() + timeoutMs;
  let buffered = "";
  while (Date.now() < deadline) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = await Promise.race([
      reader.read(),
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), deadline - Date.now());
      }),
    ]);
    clearTimeout(timer);
    if (next === "timeout" || next.done) return undefined;
    buffered += decoder.decode(next.value, { stream: true });
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data.startsWith("{")) continue;
      const chunk = JSON.parse(data) as Record<string, unknown>;
      if (match(chunk)) return chunk;
    }
  }
  return undefined;
}

/** Sends one user message to the chat endpoint, shaped like the web client. */
export async function sendChat(
  app: App,
  headers: Headers,
  text: string,
  {
    threadId = randomUUID(),
    signal,
  }: { threadId?: string; signal?: AbortSignal } = {},
) {
  return postChat(
    app,
    headers,
    {
      messages: [userMessage(text)],
      threadId,
      provider: CHAT_PROVIDER,
      model: CHAT_MODEL,
    },
    signal,
  );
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
