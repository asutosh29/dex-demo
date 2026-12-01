import { APICallError } from "ai";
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
import { sendChat, signedInUserWithKey, streamErrors } from "./helpers/chat";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";

// Whatever model the agent resolves comes from the current test's script.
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

/** What a provider SDK throws when its HTTP call fails with `statusCode`. */
const providerError = (statusCode: number) =>
  new APICallError({
    message: `Provider refused the call: internal-provider-detail`,
    url: "https://api.groq.com/openai/v1/chat/completions",
    requestBodyValues: {},
    statusCode,
    responseBody: '{"error":{"message":"internal-provider-detail"}}',
  });

/** The stream's chunk types, in order. */
const chunkTypes = (body: string) =>
  body
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => (JSON.parse(line.slice(6)) as { type: string }).type);

/** The model calls the agent made with tools (not thread-title calls). */
const agentCalls = () =>
  resolver.model!.doStreamCalls.filter((call) => call.tools?.length).length;

describe("chat stream when the model provider fails mid-run", () => {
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

  it("ends with PROVIDER_RATE_LIMITED when a 429 outlasts the SDK's retries", async () => {
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);
    const rateLimited = providerError(429);
    resolver.model = scriptedModel([
      { toolCall: { toolName: "viewCollections", input: {} } },
      { rejectWith: rateLimited },
      { rejectWith: rateLimited },
      { rejectWith: rateLimited },
    ]);

    const { status, body } = await sendChat(app, headers, "List mine");

    expect(status).toBe(200);
    // The tool step, then the first try and the AI SDK's 2 default retries.
    expect(agentCalls()).toBe(4);
    expect(streamErrors(body)).toEqual([
      {
        error: {
          code: "PROVIDER_RATE_LIMITED",
          message:
            "The model provider is rate-limiting requests. Wait a moment and try again, or switch model.",
        },
      },
    ]);
    expect(chunkTypes(body).slice(-2)).toEqual(["finish-step", "finish"]);
    expect(chunkTypes(body)).toContain("error");
    expect(body).not.toContain("internal-provider-detail");
  });

  it("ends with PROVIDER_ERROR when the provider rejects a call after a tool step", async () => {
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);
    resolver.model = scriptedModel([
      { toolCall: { toolName: "viewCollections", input: {} } },
      { rejectWith: providerError(400) },
    ]);

    const { status, body } = await sendChat(app, headers, "List mine");

    expect(status).toBe(200);
    // A 400 is not retried.
    expect(agentCalls()).toBe(2);
    expect(streamErrors(body)).toEqual([
      {
        error: {
          code: "PROVIDER_ERROR",
          message:
            "The model provider returned an error. Try again or switch model.",
        },
      },
    ]);
    expect(chunkTypes(body)).toContain("error");
    expect(body).not.toContain("internal-provider-detail");
  });
});
