import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
import { db } from "~/db/client";
import { freeUsageTable } from "~/db/schema";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { createSignedInUser } from "./helpers/auth";
import {
  postChat,
  sendChat,
  signedInUserWithKey,
  toolOutput,
  userMessage,
} from "./helpers/chat";
import {
  blockExternalFetch,
  scriptedModel,
  type ScriptedStep,
} from "./helpers/mock-model";

const resolver = vi.hoisted(() => ({
  model: undefined as ReturnType<typeof scriptedModel> | undefined,
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => {
    if (!resolver.model) throw new Error("No scripted model for this test");
    return resolver.model;
  },
}));

// Tavily is never called live.
const tavilyCalls = vi.hoisted(() => ({ search: 0, extract: 0 }));
vi.mock("@tavily/core", () => ({
  tavily: () => ({
    search: async () => {
      tavilyCalls.search++;
      return {
        results: [{ title: "T", url: "https://example.com", content: "c" }],
      };
    },
    extract: async (urls: string[]) => {
      tavilyCalls.extract++;
      return { results: urls.map((url) => ({ url, rawContent: "page" })) };
    },
  }),
}));

function sendFree(app: App, headers: Headers) {
  return postChat(app, headers, {
    messages: [userMessage("Look this up")],
    threadId: randomUUID(),
    provider: "free",
    model: "free/openai/gpt-oss-20b",
  });
}

const search = (toolCallId: string): ScriptedStep => ({
  toolCall: { toolName: "webSearch", input: { query: "dex" }, toolCallId },
});
const fetchPage = (toolCallId: string): ScriptedStep => ({
  toolCall: {
    toolName: "webFetch",
    input: { urls: ["https://example.com"] },
    toolCallId,
  },
});

async function webCallsUsed(userId: string) {
  const row = await db.query.freeUsageTable.findFirst({
    where: eq(freeUsageTable.userId, userId),
  });
  return row?.webCallsUsed;
}

describe("free-tier web-call cap", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    tavilyCalls.search = 0;
    tavilyCalls.extract = 0;
    expect(blocked).toEqual([]);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("stops web calls at 30 with a tool error, and the agent still answers", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();
    await db
      .insert(freeUsageTable)
      .values({ userId: user.id, promptsUsed: 0, webCallsUsed: 28 });

    resolver.model = scriptedModel([
      search("call-1"),
      fetchPage("call-2"),
      search("call-3"),
      { text: "Answer without fresh web results." },
    ]);
    const { status, body } = await sendFree(app, headers);

    expect(status).toBe(200);
    expect(Array.isArray(toolOutput(body, "call-1"))).toBe(true);
    expect(Array.isArray(toolOutput(body, "call-2"))).toBe(true);
    expect(toolOutput(body, "call-3")).toEqual({
      error: {
        code: "FREE_WEB_CALLS_EXHAUSTED",
        message: expect.stringContaining(
          "no longer available on the free tier",
        ),
      },
    });
    expect(body).toContain("Answer without fresh web results.");
    expect(tavilyCalls).toEqual({ search: 1, extract: 1 });
    expect(await webCallsUsed(user.id)).toBe(30);
  });

  it("does not count web calls on runs with the user's own key", async () => {
    const app = await createApp();
    const { user, headers } = await signedInUserWithKey(app);
    await db
      .insert(freeUsageTable)
      .values({ userId: user.id, promptsUsed: 3, webCallsUsed: 30 });

    resolver.model = scriptedModel([search("call-1"), { text: "Done." }]);
    const { status, body } = await sendChat(app, headers, "Look this up");

    expect(status).toBe(200);
    expect(Array.isArray(toolOutput(body, "call-1"))).toBe(true);
    expect(tavilyCalls.search).toBe(1);
    expect(await webCallsUsed(user.id)).toBe(30);
  });

  it("never caps or counts web calls for a FREE_UNLIMITED_EMAILS admin", async () => {
    const app = await createApp();
    // Listed in .env.test as "free-web-admin@example.test"; case doesn't matter.
    const { user, headers } = await createSignedInUser({
      email: "FREE-WEB-ADMIN@example.test",
    });
    await db
      .insert(freeUsageTable)
      .values({ userId: user.id, promptsUsed: 0, webCallsUsed: 30 });

    resolver.model = scriptedModel([
      search("call-1"),
      fetchPage("call-2"),
      { text: "Answer with fresh web results." },
    ]);
    const { status, body } = await sendFree(app, headers);

    expect(status).toBe(200);
    expect(Array.isArray(toolOutput(body, "call-1"))).toBe(true);
    expect(Array.isArray(toolOutput(body, "call-2"))).toBe(true);
    expect(tavilyCalls).toEqual({ search: 1, extract: 1 });
    expect(await webCallsUsed(user.id)).toBe(30);
    expect(
      await freeAllowanceService.consumeWebCall(
        user.id,
        " free-web-admin@EXAMPLE.test ",
      ),
    ).toBe(true);
  });

  it("parallel web calls can't exceed the cap", async () => {
    const { user } = await createSignedInUser();
    await db
      .insert(freeUsageTable)
      .values({ userId: user.id, promptsUsed: 1, webCallsUsed: 25 });

    const taken = await Promise.all(
      Array.from({ length: 20 }, () =>
        freeAllowanceService.consumeWebCall(user.id),
      ),
    );

    expect(taken.filter(Boolean)).toHaveLength(5);
    expect(await webCallsUsed(user.id)).toBe(30);
  });
});
