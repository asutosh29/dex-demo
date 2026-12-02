import { afterEach, describe, expect, it, vi } from "vitest";

const resolver = vi.hoisted(() => ({
  calls: [] as unknown[][],
}));
vi.mock("~/lib/model-resolver", () => ({
  resolveModel: (...args: unknown[]) => {
    resolver.calls.push(args);
    return "resolved-model";
  },
}));

/** Loads the free model with `vars` set on top of the test env. */
async function loadFreeModel(vars: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  return import("./free-model");
}

describe("free model from FREE_MODEL_* env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resolver.calls = [];
  });

  it("defaults to Groq's GPT-OSS 20B on GROQ_API_KEY", async () => {
    const { freeModel, isFreeModel, resolveFreeModel } = await loadFreeModel(
      {},
    );

    expect(freeModel).toEqual({
      id: "free/openai/gpt-oss-20b",
      modelId: "openai/gpt-oss-20b",
      name: "GPT-OSS 20B",
    });
    expect(isFreeModel("free", "free/openai/gpt-oss-20b")).toBe(true);
    expect(isFreeModel("groq", "free/openai/gpt-oss-20b")).toBe(false);
    expect(isFreeModel("free", "free/other")).toBe(false);

    resolveFreeModel();
    expect(resolver.calls).toEqual([
      ["groq", "openai/gpt-oss-20b", "test-groq-key", {}],
    ]);
  });

  it("sends an openai-compatible free model to its endpoint with its own key", async () => {
    const { freeModel, resolveFreeModel } = await loadFreeModel({
      FREE_MODEL_PROVIDER: "openai-compatible",
      FREE_MODEL_ENDPOINT: "https://api.example.test/v1",
      FREE_MODEL: "deepseek/deepseek-v4.1-flash-1017-free",
      FREE_MODEL_API_KEY: "sk-free",
      FREE_MODEL_NAME: "DeepSeek Free",
    });

    expect(freeModel).toEqual({
      id: "free/deepseek/deepseek-v4.1-flash-1017-free",
      modelId: "deepseek/deepseek-v4.1-flash-1017-free",
      name: "DeepSeek Free",
    });

    resolveFreeModel();
    expect(resolver.calls).toEqual([
      [
        "openai-compatible",
        "deepseek/deepseek-v4.1-flash-1017-free",
        "sk-free",
        { baseURL: "https://api.example.test/v1" },
      ],
    ]);
  });

  it("names a model with no FREE_MODEL_NAME and no catalogue entry by its ID", async () => {
    const { freeModel } = await loadFreeModel({
      FREE_MODEL_PROVIDER: "openai-compatible",
      FREE_MODEL_ENDPOINT: "https://api.tokenrouter.com/v1",
      FREE_MODEL: "deepseek/deepseek-v4.1-flash-1017-free",
      FREE_MODEL_API_KEY: "sk-free",
    });

    expect(freeModel.name).toBe("deepseek/deepseek-v4.1-flash-1017-free");
  });
});
