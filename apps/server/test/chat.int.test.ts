import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { inspect } from "node:util";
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
import { createLogger } from "~/lib/logger";
import { createSignedInUser } from "./helpers/auth";
import {
  blockExternalFetch,
  scriptedModel,
  type ScriptedStep,
} from "./helpers/mock-model";

// Model resolution's single entry point: whatever the agent resolves for the
// user's stored key comes from the current test's scripted mock. It is not
// cleared between tests, so late background calls still hit a mock.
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

const PROVIDER = "groq";
const MODEL = "groq/openai/gpt-oss-120b";
const PROVIDER_KEY = "gsk_test_not_a_real_key";

async function trpcMutation(
  app: App,
  headers: Headers,
  path: string,
  input: unknown,
) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request(`http://localhost/api/trpc/${path}`, {
      method: "POST",
      headers: h,
      body: JSON.stringify(input),
    }),
  );
  expect(res.status).toBe(200);
}

/** Signs a user in and stores their key for the supported model's provider. */
async function signedInUserWithKey(app: App) {
  const { user, headers } = await createSignedInUser({ name: "Ada" });
  await trpcMutation(app, headers, "aiKeys.store", {
    provider: PROVIDER,
    key: PROVIDER_KEY,
  });
  return { user, headers };
}

/** Sends one user message to the chat endpoint, shaped like the web client. */
async function sendChat(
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
        data: { provider: PROVIDER, model: MODEL },
      }),
    }),
  );
  return { status: res.status, body: await res.text() };
}

describe("chat endpoint driven by a mock model", () => {
  let blocked: string[];

  function useScript(steps: ScriptedStep[]) {
    resolver.model = scriptedModel(steps);
  }

  const expectNoProviderRequest = () =>
    expect(blocked, "no real provider request may be attempted").toEqual([]);

  // Installed for the whole file so background work that outlives a test
  // (e.g. thread-title generation) is still guarded.
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    resolver.calls = [];
    expectNoProviderRequest();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    expectNoProviderRequest();
  });

  it("streams the model's text back to a signed-in user", async () => {
    const app = await createApp();
    const { user, headers } = await signedInUserWithKey(app);
    useScript([{ text: "Hello from the mock model." }]);

    const { status, body } = await sendChat(app, headers, user.id, "Hi!");

    expect(status).toBe(200);
    expect(body).toContain("Hello from the mock model.");
    expect(resolver.calls[0]).toEqual({
      provider: PROVIDER,
      modelId: MODEL,
      apiKey: PROVIDER_KEY,
    });
  });

  it("runs a scripted tool call as the user and streams the tool's result", async () => {
    const app = await createApp();
    const { user, headers } = await signedInUserWithKey(app);
    await trpcMutation(app, headers, "collections.create", {
      title: "Mock-driven reading list",
    });
    useScript([
      { toolCall: { toolName: "viewCollections", input: {} } },
      { text: "You have one collection." },
    ]);

    const { status, body } = await sendChat(
      app,
      headers,
      user.id,
      "What collections do I have?",
    );

    expect(status).toBe(200);
    // The tool resolved the user from the request context, so its output
    // lists the collection this user just created.
    expect(body).toContain('"type":"tool-output-available"');
    expect(body).toContain("Mock-driven reading list");
    expect(body).toContain("You have one collection.");
  });

  it("does not write the request's cookie to console or log output", async () => {
    const captured: string[] = [];
    const destination = new Writable({
      write(chunk, _enc, cb) {
        captured.push(chunk.toString());
        cb();
      },
    });
    const logger = createLogger({
      level: "debug",
      environment: "test",
      destination,
    });
    const methods = ["log", "info", "warn", "error", "debug"] as const;
    const spies = methods.map((m) =>
      vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
        captured.push(args.map((a) => inspect(a, { depth: 10 })).join(" "));
      }),
    );
    try {
      const app = await createApp({ logger });
      const { user, headers } = await signedInUserWithKey(app);
      const cookie = headers.get("cookie");
      const sessionToken = cookie?.split("=").slice(1).join("=");
      expect(sessionToken).toBeTruthy();
      useScript([{ text: "ok" }]);

      const { status } = await sendChat(app, headers, user.id, "Hi!");

      expect(status).toBe(200);
      expect(captured.join("\n")).toContain("request completed");
      expect(captured.join("\n")).toContain(`"userId":"${user.id}"`);
      expect(captured.join("\n")).not.toContain(sessionToken!);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
