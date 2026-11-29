import { afterEach, describe, expect, it, vi } from "vitest";

async function loadEnv(secret: string) {
  vi.resetModules();
  vi.stubEnv("AI_KEY_ENCRYPTION_SECRET", secret);
  return import("~/lib/env");
}

describe("AI_KEY_ENCRYPTION_SECRET", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts a 64-character hex secret", async () => {
    const { env } = await loadEnv(
      "0123456789abcdefABCDEF".repeat(3).slice(0, 64),
    );
    expect(env.AI_KEY_ENCRYPTION_SECRET).toHaveLength(64);
  });

  it("rejects a 64-character non-hex secret with a clear message", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(loadEnv("g".repeat(64))).rejects.toThrow(
      "Invalid environment variables",
    );
    expect(JSON.stringify(errors.mock.calls)).toMatch(
      /AI_KEY_ENCRYPTION_SECRET.*64 hexadecimal/s,
    );
    errors.mockRestore();
  });
});

describe("MASTRA_DEV", () => {
  afterEach(() => vi.unstubAllEnvs());

  async function loadEnvWith(vars: Record<string, string>) {
    vi.resetModules();
    for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
    return import("~/lib/env");
  }

  it("fails validation in production", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      loadEnvWith({ NODE_ENV: "production", MASTRA_DEV: "true" }),
    ).rejects.toThrow("Invalid environment variables");
    expect(JSON.stringify(errors.mock.calls)).toMatch(/MASTRA_DEV/);
    errors.mockRestore();
  });

  it("is allowed outside production", async () => {
    const { env } = await loadEnvWith({
      NODE_ENV: "development",
      MASTRA_DEV: "true",
    });
    expect(env.NODE_ENV).toBe("development");
  });
});
