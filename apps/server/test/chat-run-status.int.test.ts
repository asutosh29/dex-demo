import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp } from "~/app";
import {
  openChat,
  readUntil,
  sendChat,
  signedInUserWithKey,
  streamErrors,
} from "./helpers/chat";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";

// The agent resolves the current test's scripted model, or the real
// provider SDK model when the test sets none.
const resolver = vi.hoisted(() => ({
  model: undefined as ReturnType<typeof scriptedModel> | undefined,
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/model-resolver")>();
  return {
    ...actual,
    resolveModel: (...args: Parameters<typeof actual.resolveModel>) =>
      resolver.model ?? actual.resolveModel(...args),
  };
});

const isRunStatus = (chunk: Record<string, unknown>) =>
  chunk.type === "data-run-status";

describe("chat run status while the provider makes the run wait", () => {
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

  it("announces Mastra's 10 second pause when the provider's token budget runs low", async () => {
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);
    resolver.model = scriptedModel([
      {
        toolCall: { toolName: "viewCollections", input: {} },
        responseHeaders: { "x-ratelimit-remaining-tokens": "1500" },
      },
      { text: "Done" },
    ]);
    const client = new AbortController();

    const res = await openChat(app, headers, "List mine", {
      signal: client.signal,
    });
    const reader = res.body!.getReader();
    // Sent as the pause starts, well before the 10 seconds are up.
    const status = await readUntil(reader, isRunStatus, 5_000);
    client.abort();
    await reader.cancel().catch(() => {});

    expect(status).toEqual({
      type: "data-run-status",
      transient: true,
      data: {
        kind: "rate_limit_wait",
        seconds: 10,
        reason: "approaching_limit",
      },
    });
  });
});

/** The run statuses streamed in a finished chat response body. */
const runStatuses = (body: string) =>
  body
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>)
    .filter(isRunStatus);

describe("chat run status while Mastra retries a rate-limited model call", () => {
  beforeAll(() => {
    // The real Groq SDK model: the provider refuses every call with 429
    // and a 1 second retry-after.
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (!url.startsWith("https://api.groq.com/")) {
        throw new Error(`Unexpected request in test: ${url}`);
      }
      return new Response(
        JSON.stringify({ error: { message: "Rate limit reached" } }),
        {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "1" },
        },
      );
    });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("announces each wait before a retry, then fails as rate-limited", async () => {
    resolver.model = undefined;
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);

    const { body } = await sendChat(app, headers, "Hi");

    // Mastra retries twice: after max(1s backoff, 1s retry-after), then
    // after max(2s backoff, 1s retry-after). The third refusal is final.
    expect(runStatuses(body)).toEqual([
      {
        type: "data-run-status",
        transient: true,
        data: { kind: "rate_limit_wait", seconds: 1, reason: "rate_limited" },
      },
      {
        type: "data-run-status",
        transient: true,
        data: { kind: "rate_limit_wait", seconds: 2, reason: "rate_limited" },
      },
    ]);
    expect(streamErrors(body)).toEqual([
      { error: expect.objectContaining({ code: "PROVIDER_RATE_LIMITED" }) },
    ]);
  });
});
