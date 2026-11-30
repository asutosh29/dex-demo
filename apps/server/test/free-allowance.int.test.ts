import { randomUUID } from "node:crypto";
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
import { env } from "~/lib/env";
import { mastra } from "~/mastra";
import { createSignedInUser } from "./helpers/auth";
import { postChat, userMessage } from "./helpers/chat";
import {
  blockExternalFetch,
  scriptedModel,
  type ScriptedStep,
} from "./helpers/mock-model";
import { trpcMutation, trpcQuery } from "./helpers/trpc";

// Model resolution's single entry point, as in chat.int.test.ts: records
// which key each run was resolved with and returns the test's mock model.
const resolver = vi.hoisted(() => ({
  model: undefined as ReturnType<typeof scriptedModel> | undefined,
  calls: [] as { provider: string; modelId: string; apiKey: string }[],
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: (provider: string, modelId: string, apiKey: string) => {
    resolver.calls.push({ provider, modelId, apiKey });
    if (!resolver.model) throw new Error("No scripted model for this test");
    return resolver.model;
  },
}));

const FREE_PROVIDER = "groq";
const FREE_MODEL = "groq/openai/gpt-oss-20b";

/** Sends one message on the free model. */
function sendFree(app: App, headers: Headers, text = "Hi!") {
  return postChat(app, headers, {
    messages: [userMessage(text)],
    threadId: randomUUID(),
    provider: FREE_PROVIDER,
    model: FREE_MODEL,
  });
}

type FreeStatus = {
  offered: boolean;
  model: string;
  promptLimit: number;
  promptsLeft: number;
};

function freeStatus(app: App, headers: Headers) {
  return trpcQuery<FreeStatus>(app, headers, "freeAllowance.status");
}

/** Silences the agent's own error log for a provider failure the test forces. */
function quietAgentErrors() {
  const agentLogger = (
    mastra.getAgent("dexAgent") as unknown as {
      logger: { error: (...args: unknown[]) => void };
    }
  ).logger;
  return vi.spyOn(agentLogger, "error").mockImplementation(() => {});
}

function errorOf(body: string) {
  return (JSON.parse(body) as { error: Record<string, unknown> }).error;
}

describe("free allowance for keyless users", () => {
  let blocked: string[];

  function useScript(steps: ScriptedStep[]) {
    resolver.model = scriptedModel(steps);
  }

  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    resolver.calls = [];
    expect(blocked, "no real provider request may be attempted").toEqual([]);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("runs a keyless user's first 3 prompts on the server's key, then refuses the 4th with 429 FREE_ALLOWANCE_EXHAUSTED", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();

    for (let i = 0; i < 3; i++) {
      useScript([{ text: "Free reply." }]);
      const { status, body } = await sendFree(app, headers);
      expect(status).toBe(200);
      expect(body).toContain("Free reply.");
    }
    expect(resolver.calls).toContainEqual({
      provider: FREE_PROVIDER,
      modelId: FREE_MODEL,
      apiKey: env.GROQ_API_KEY,
    });
    resolver.calls = [];

    const { status, body } = await sendFree(app, headers);

    expect(status).toBe(429);
    expect(errorOf(body)).toEqual({
      code: "FREE_ALLOWANCE_EXHAUSTED",
      message: expect.any(String),
    });
    expect(resolver.calls).toEqual([]);
  });

  it("reports the free model and prompts left to a keyless user", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();

    expect(await freeStatus(app, headers)).toEqual({
      offered: true,
      model: FREE_MODEL,
      promptLimit: 3,
      promptsLeft: 3,
    });

    useScript([{ text: "Free reply." }]);
    await sendFree(app, headers);

    expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 2 });
  });

  it("lets parallel requests take no more than 3 prompts between them", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    useScript(Array.from({ length: 8 }, () => ({ text: "Free reply." })));

    const results = await Promise.all(
      Array.from({ length: 8 }, () => sendFree(app, headers)),
    );

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 429, 429, 429, 429, 429]);
    expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 0 });
  });

  it("gives the prompt back when the provider fails before any output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const agentErrors = quietAgentErrors();
    useScript([{ failBeforeOutput: new Error("provider unavailable") }]);

    try {
      const { status, body } = await sendFree(app, headers);

      expect(status).toBe(200);
      expect(body).toContain('"type":"error"');
      expect(body).not.toContain("text-delta");
      expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 3 });
    } finally {
      agentErrors.mockRestore();
    }
  });

  it("keeps the prompt when the provider fails after streaming some output", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const agentErrors = quietAgentErrors();
    useScript([{ failWith: new Error("provider dropped the stream") }]);

    try {
      const { status, body } = await sendFree(app, headers);

      expect(status).toBe(200);
      expect(body).toContain("Partial answer");
      expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 2 });
    } finally {
      agentErrors.mockRestore();
    }
  });

  it("does not offer the free model to a user with a key for any provider", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    await trpcMutation(app, headers, "aiKeys.store", {
      provider: "openai",
      key: "sk_test_not_a_real_key",
    });
    useScript([{ text: "should not run" }]);

    const { status, body } = await sendFree(app, headers);

    expect(status).toBe(400);
    expect(errorOf(body)).toMatchObject({
      code: "AI_KEY_MISSING",
      details: { provider: FREE_PROVIDER },
    });
    expect(resolver.calls).toEqual([]);
    expect(await freeStatus(app, headers)).toMatchObject({
      offered: false,
      promptsLeft: 3,
    });
  });

  it("runs the free model on the user's own key once they store one for its provider", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    await trpcMutation(app, headers, "aiKeys.store", {
      provider: FREE_PROVIDER,
      key: "gsk_test_not_a_real_key",
    });
    useScript([{ text: "Own-key reply." }]);

    const { status } = await sendFree(app, headers);

    expect(status).toBe(200);
    expect(resolver.calls[0]).toMatchObject({
      apiKey: "gsk_test_not_a_real_key",
    });
    expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 3 });
  });

  it("refuses other models to a keyless user with AI_KEY_MISSING and takes no prompt", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    useScript([{ text: "should not run" }]);

    const { status, body } = await postChat(app, headers, {
      messages: [userMessage("Hi")],
      threadId: randomUUID(),
      provider: "groq",
      model: "groq/openai/gpt-oss-120b",
    });

    expect(status).toBe(400);
    expect(errorOf(body)).toMatchObject({ code: "AI_KEY_MISSING" });
    expect(resolver.calls).toEqual([]);
    expect(await freeStatus(app, headers)).toMatchObject({ promptsLeft: 3 });
  });

  it("ends a run stopped at the step limit with finish reason tool-calls", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    // More tool calls than any step limit; the run is cut off mid-plan.
    useScript(
      Array.from({ length: 60 }, (_, i) => ({
        toolCall: {
          toolName: "viewCollections",
          input: {},
          toolCallId: `call-${i}`,
        },
      })),
    );

    const { status, body } = await sendFree(app, headers);

    expect(status).toBe(200);
    expect(body).toContain('"type":"finish","finishReason":"tool-calls"');
  });
});
