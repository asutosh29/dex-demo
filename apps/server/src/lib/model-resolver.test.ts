import { generateText, type LanguageModel } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveModel as resolveMastraModel } from "./model-resolver";

// resolveModel is typed for Mastra; these tests drive it through the AI SDK.
const resolveModel = (...args: Parameters<typeof resolveMastraModel>) =>
  resolveMastraModel(...args) as LanguageModel;

interface CapturedRequest {
  url: string;
  authorization: string | null;
  body: { model?: string };
}

/** Stubs fetch with a minimal Chat Completions reply and records each request. */
function stubChatCompletions(): CapturedRequest[] {
  const requests: CapturedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      requests.push({
        url: input instanceof Request ? input.url : input.toString(),
        authorization: headers.get("authorization"),
        body: JSON.parse(String(init?.body ?? "{}")),
      });
      return Response.json({
        id: "chatcmpl-1",
        object: "chat.completion",
        created: 0,
        model: "openai/gpt-4o",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "hello" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    },
  );
  return requests;
}

describe("resolveModel (openrouter)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls OpenRouter's Chat Completions endpoint with the user's key", async () => {
    const requests = stubChatCompletions();

    const { text } = await generateText({
      model: resolveModel("openrouter", "openai/gpt-4o", "sk-or-user"),
      prompt: "hi",
    });

    expect(text).toBe("hello");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      url: "https://openrouter.ai/api/v1/chat/completions",
      authorization: "Bearer sk-or-user",
      body: { model: "openai/gpt-4o" },
    });
  });

  it("resolves ids with and without the openrouter/ prefix identically", async () => {
    const requests = stubChatCompletions();

    for (const id of ["openrouter/openai/gpt-4o", "openai/gpt-4o"]) {
      await generateText({
        model: resolveModel("openrouter", id, "k"),
        prompt: "hi",
      });
    }

    expect(requests.map((r) => r.body.model)).toEqual([
      "openai/gpt-4o",
      "openai/gpt-4o",
    ]);
  });
});

describe("resolveModel (openai-compatible)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls Chat Completions at the given baseURL with the model ID as is", async () => {
    const requests = stubChatCompletions();

    const { text } = await generateText({
      model: resolveModel(
        "openai-compatible",
        "deepseek/deepseek-v4.1-flash-1017-free",
        "sk-free",
        { baseURL: "https://api.example.test/v1" },
      ),
      prompt: "hi",
    });

    expect(text).toBe("hello");
    expect(requests[0]).toMatchObject({
      url: "https://api.example.test/v1/chat/completions",
      authorization: "Bearer sk-free",
      body: { model: "deepseek/deepseek-v4.1-flash-1017-free" },
    });
  });

  it("refuses to resolve without a baseURL", () => {
    expect(() => resolveModel("openai-compatible", "m", "k")).toThrow(
      "openai-compatible needs a baseURL",
    );
  });
});
