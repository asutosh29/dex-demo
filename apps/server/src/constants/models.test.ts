import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, SUPPORTED_MODELS } from "./models";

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
