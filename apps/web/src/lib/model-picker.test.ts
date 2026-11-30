import { describe, expect, it } from "vitest";
import type { Model } from "@repo/server/models";
import { groupModelsByProvider, initialProvider } from "./model-picker";

const model = (provider: Model["provider"], slug: string): Model => ({
  provider,
  id: `${provider}/${slug}`,
  modelId: slug,
  name: slug.toUpperCase(),
  description: "",
});

const catalogue: Model[] = [
  model("openrouter", "kimi"),
  model("groq", "gpt-oss-120b"),
  model("openai", "gpt-5.4"),
  model("groq", "qwen3"),
];

describe("groupModelsByProvider", () => {
  it("groups each provider's models together in catalogue order", () => {
    const groups = groupModelsByProvider(catalogue, new Set());

    expect(groups.map((g) => g.provider)).toEqual([
      "openrouter",
      "groq",
      "openai",
    ]);
    expect(groups[1]!.models.map((m) => m.id)).toEqual([
      "groq/gpt-oss-120b",
      "groq/qwen3",
    ]);
  });

  it("marks providers without a stored key and lists keyed ones first", () => {
    const groups = groupModelsByProvider(catalogue, new Set(["openai"]));

    expect(
      groups.map((g) => ({ provider: g.provider, hasKey: g.hasKey })),
    ).toEqual([
      { provider: "openai", hasKey: true },
      { provider: "openrouter", hasKey: false },
      { provider: "groq", hasKey: false },
    ]);
  });
});

describe("initialProvider", () => {
  const groups = groupModelsByProvider(catalogue, new Set(["openai"]));

  it("opens on the selected model's provider", () => {
    expect(initialProvider(groups, "groq/qwen3")).toBe("groq");
  });

  it("falls back to the first provider when the model is unknown", () => {
    expect(initialProvider(groups, "nope/missing")).toBe("openai");
    expect(initialProvider([], "groq/qwen3")).toBeUndefined();
  });
});
