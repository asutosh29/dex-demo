import { describe, expect, it } from "vitest";
import { resolveModel } from "./model-resolver";

describe("resolveModel (openrouter)", () => {
  it("returns a model object using the user's key and the OpenRouter base URL", () => {
    const model: any = resolveModel(
      "openrouter",
      "openai/gpt-4o",
      "sk-or-user",
    );
    expect(typeof model).toBe("object");
    expect(model.config.url({ path: "/chat/completions" })).toContain(
      "https://openrouter.ai/api/v1",
    );
    expect(model.config.headers().authorization).toBe("Bearer sk-or-user");
  });

  it("resolves ids with and without the openrouter/ prefix identically", () => {
    const a: any = resolveModel("openrouter", "openrouter/openai/gpt-4o", "k");
    const b: any = resolveModel("openrouter", "openai/gpt-4o", "k");
    expect(a.modelId).toBe("openai/gpt-4o");
    expect(b.modelId).toBe("openai/gpt-4o");
  });
});
