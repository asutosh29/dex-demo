import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, SUPPORTED_MODELS, isSupportedModel } from "./models";

describe("model catalogue", () => {
  it("only references providers in the provider tuple", () => {
    for (const m of SUPPORTED_MODELS) {
      expect(AI_PROVIDERS).toContain(m.provider);
    }
  });

  it("has unique catalogue IDs", () => {
    const ids = SUPPORTED_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("isSupportedModel", () => {
  it("accepts a catalogue model under its own provider", () => {
    expect(isSupportedModel("groq", "groq/openai/gpt-oss-120b")).toBe(true);
  });

  it("rejects a catalogue model under another provider", () => {
    expect(isSupportedModel("openai", "groq/openai/gpt-oss-120b")).toBe(false);
  });

  it("rejects a model outside the catalogue", () => {
    expect(isSupportedModel("groq", "groq/not-a-real-model")).toBe(false);
  });
});
