import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, type App } from "~/app";
import { createSignedInUser } from "./helpers/auth";
import { userMessage } from "./helpers/chat";
import { blockExternalFetch } from "./helpers/mock-model";
import { trpcQuery } from "./helpers/trpc";

type Chunk = { type: string; [key: string]: unknown };

/*
 * The upstream UI message stream `/chat` relays, scripted per test. This is
 * Mastra's stream as `/chat` receives it, so the test can make it fail in
 * ways the mock model can't: the stream itself erroring, or never ending.
 */
const upstream = vi.hoisted(() => ({
  stream: undefined as (() => ReadableStream<Chunk>) | undefined,
  cancelled: false,
}));
vi.mock("@mastra/ai-sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@mastra/ai-sdk")>()),
  handleChatStream: async () => {
    if (!upstream.stream) throw new Error("No upstream stream for this test");
    return upstream.stream();
  },
}));

const FREE_PROVIDER = "groq";
const FREE_MODEL = "groq/openai/gpt-oss-20b";

function postFree(app: App, headers: Headers) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  return app.fetch(
    new Request("http://localhost/chat", {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        messages: [userMessage("Hi!")],
        threadId: randomUUID(),
        provider: FREE_PROVIDER,
        model: FREE_MODEL,
      }),
    }),
  );
}

async function promptsLeft(app: App, headers: Headers) {
  const status = await trpcQuery<{ promptsLeft: number }>(
    app,
    headers,
    "freeAllowance.status",
  );
  return status.promptsLeft;
}

/**
 * Emits `chunks` one per read, then fails the stream itself with `error`
 * (erroring up front would discard chunks not yet read).
 */
function erroringStream(chunks: Chunk[], error: Error) {
  return () => {
    const queue = [...chunks];
    return new ReadableStream<Chunk>({
      pull(controller) {
        const chunk = queue.shift();
        if (chunk) controller.enqueue(chunk);
        else controller.error(error);
      },
    });
  };
}

/** Emits `chunks`, then stays open until cancelled. */
function hangingStream(chunks: Chunk[]) {
  return () =>
    new ReadableStream<Chunk>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
      },
      cancel() {
        upstream.cancelled = true;
      },
    });
}

const START: Chunk[] = [{ type: "start" }, { type: "start-step" }];
const OUTPUT: Chunk[] = [
  { type: "text-start", id: "t1" },
  { type: "text-delta", id: "t1", delta: "Partial answer" },
];

describe("free prompt refund when the upstream stream fails", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterAll(() => {
    expect(blocked).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("gives the prompt back when the stream errors before any output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    upstream.stream = erroringStream(START, new Error("socket hang up"));

    const res = await postFree(app, headers);
    expect(res.status).toBe(200);
    await res.text().catch(() => {});

    await vi.waitFor(async () =>
      expect(await promptsLeft(app, headers)).toBe(3),
    );
  });

  it("keeps the prompt when the stream errors after some output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    upstream.stream = erroringStream(
      [...START, ...OUTPUT],
      new Error("socket hang up"),
    );

    const res = await postFree(app, headers);
    await res.text().catch(() => {});

    expect(await promptsLeft(app, headers)).toBe(2);
  });

  it("gives the prompt back when the client cancels before any output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    upstream.cancelled = false;
    upstream.stream = hangingStream(START);

    const res = await postFree(app, headers);
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();

    await vi.waitFor(async () => {
      expect(upstream.cancelled).toBe(true);
      expect(await promptsLeft(app, headers)).toBe(3);
    });
  });

  it("keeps the prompt when the client cancels after some output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    upstream.cancelled = false;
    upstream.stream = hangingStream([...START, ...OUTPUT]);

    const res = await postFree(app, headers);
    const reader = res.body!.getReader();
    let text = "";
    while (!text.includes("Partial answer")) {
      const { value } = await reader.read();
      text += new TextDecoder().decode(value);
    }
    await reader.cancel();

    await vi.waitFor(() => expect(upstream.cancelled).toBe(true));
    expect(await promptsLeft(app, headers)).toBe(2);
  });
});
