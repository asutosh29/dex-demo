import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import { MockLanguageModelV3, simulateReadableStream } from "ai/test";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, type App } from "~/app";
import {
  CHAT_MODEL,
  CHAT_PROVIDER,
  readUntil,
  signedInUserWithKey,
  userMessage,
} from "./helpers/chat";
import { blockExternalFetch } from "./helpers/mock-model";
import { trpcQuery } from "./helpers/trpc";

type StreamResult = Awaited<ReturnType<MockLanguageModelV3["doStream"]>>;
type StreamPart =
  StreamResult["stream"] extends ReadableStream<infer P> ? P : never;

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

const AFTER_STOP_TITLE = "Created after stop";

/**
 * A model whose one agent step streams 20 words slowly (one part per 100ms)
 * and then calls createCollection. Records how many parts the run pulled,
 * and the abort signal Mastra gave the call.
 */
function slowModel() {
  const parts: StreamPart[] = [
    { type: "text-start", id: "t1" },
    ...Array.from({ length: 20 }, (_, i) => ({
      type: "text-delta" as const,
      id: "t1",
      delta: `word${i} `,
    })),
    { type: "text-end", id: "t1" },
    {
      type: "tool-call",
      toolCallId: "call-1",
      toolName: "createCollection",
      input: JSON.stringify({ title: AFTER_STOP_TITLE }),
    },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "tool_calls" },
      usage,
    },
  ];
  const run = {
    total: parts.length,
    pulled: 0,
    agentCalls: 0,
    signal: undefined as AbortSignal | undefined,
  };
  const model = new MockLanguageModelV3({
    doStream: async ({ tools, abortSignal }) => {
      // Thread-title generation: no tools, answered at once.
      if (!tools?.length) {
        return {
          stream: simulateReadableStream<StreamPart>({
            chunks: [
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: "Title" },
              { type: "text-end", id: "t" },
              {
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage,
              },
            ],
          }),
        };
      }
      run.agentCalls += 1;
      run.signal = abortSignal;
      let next = 0;
      return {
        stream: new ReadableStream<StreamPart>({
          async pull(controller) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            if (next >= parts.length) return controller.close();
            run.pulled += 1;
            controller.enqueue(parts[next++]);
          },
        }),
      };
    },
  });
  return { model, run };
}

const resolver = vi.hoisted(() => ({
  model: undefined as MockLanguageModelV3 | undefined,
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => {
    if (!resolver.model) throw new Error("No scripted model for this test");
    return resolver.model;
  },
}));

/** Serves `app` over real HTTP on a free port, as in production. */
async function listen(app: App): Promise<{ url: string; server: ServerType }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port: 0 }, (info: AddressInfo) =>
      resolve({ url: `http://localhost:${info.port}`, server }),
    );
  });
}

type SavedMessage = {
  role: string;
  content: { parts: { type: string; text?: string }[] };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("stopping a chat run (the client aborts its /chat request)", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    expect(blocked, "no real provider request may be attempted").toEqual([]);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("aborts the agent run on the server: the model stream stops and no tool runs", async () => {
    const app = await createApp();
    const { url, server } = await listen(app);
    const { headers } = await signedInUserWithKey(app);
    const { model, run } = slowModel();
    resolver.model = model;
    const threadId = randomUUID();
    const client = new AbortController();

    try {
      const h = new Headers(headers);
      h.set("Content-Type", "application/json");
      const res = await fetch(`${url}/chat`, {
        method: "POST",
        headers: h,
        signal: client.signal,
        body: JSON.stringify({
          messages: [userMessage("Write a lot, then make a collection")],
          threadId,
          provider: CHAT_PROVIDER,
          model: CHAT_MODEL,
        }),
      });
      const reader = res.body!.getReader();
      const firstWord = await readUntil(
        reader,
        (chunk) => chunk.type === "text-delta",
        5_000,
      );
      expect(firstWord).toBeDefined();

      // The user presses Stop: useChat aborts the request.
      client.abort();
      await sleep(1_000);
      const pulledAfterStop = run.pulled;
      await sleep(1_000);

      expect(run.signal?.aborted, "the model call is aborted").toBe(true);
      expect(run.pulled, "the model stream is no longer read").toBe(
        pulledAfterStop,
      );
      expect(run.pulled).toBeLessThan(run.total);
      expect(run.agentCalls).toBe(1);
      const collections = await trpcQuery<{ title: string }[]>(
        app,
        headers,
        "collections.getUserCollections",
      );
      expect(collections.map((c) => c.title)).not.toContain(AFTER_STOP_TITLE);

      // Memory keeps the user's message and the partial reply streamed up
      // to the stop (the same text the client saw), with no tool call.
      const { messages } = await trpcQuery<{ messages: SavedMessage[] }>(
        app,
        headers,
        "threads.getHistory",
        { threadId },
      );
      expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
      const reply = messages[1]!.content.parts;
      expect(reply.map((p) => p.type)).toEqual(["text"]);
      expect(reply[0]!.text).toMatch(/^word0 /);
      expect(reply[0]!.text).not.toContain("word19");
    } finally {
      server.close();
    }
  });
});
