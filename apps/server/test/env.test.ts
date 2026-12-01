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

describe("free model env", () => {
  afterEach(() => vi.unstubAllEnvs());

  async function loadEnvWith(vars: Record<string, string>) {
    vi.resetModules();
    for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
    return import("~/lib/env");
  }

  async function expectInvalid(vars: Record<string, string>, message: RegExp) {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(loadEnvWith(vars)).rejects.toThrow(
      "Invalid environment variables",
    );
    expect(JSON.stringify(errors.mock.calls)).toMatch(message);
    errors.mockRestore();
  }

  it("defaults to Groq's GPT-OSS 20B with 3 prompts and no admins", async () => {
    const { env } = await loadEnvWith({ FREE_UNLIMITED_EMAILS: "" });
    expect(env).toMatchObject({
      FREE_MODEL_PROVIDER: "groq",
      FREE_MODEL: "openai/gpt-oss-20b",
      FREE_PROMPT_LIMIT: 3,
      FREE_UNLIMITED_EMAILS: [],
    });
  });

  it("requires FREE_MODEL_ENDPOINT for openai-compatible", async () => {
    await expectInvalid(
      { FREE_MODEL_PROVIDER: "openai-compatible", FREE_MODEL_API_KEY: "k" },
      /FREE_MODEL_ENDPOINT is required/,
    );
  });

  it("requires FREE_MODEL_API_KEY for a provider other than Groq", async () => {
    await expectInvalid(
      {
        FREE_MODEL_PROVIDER: "openai-compatible",
        FREE_MODEL_ENDPOINT: "https://api.example.test/v1",
      },
      /FREE_MODEL_API_KEY is required/,
    );
  });

  it("rejects an unknown FREE_MODEL_PROVIDER", async () => {
    await expectInvalid(
      { FREE_MODEL_PROVIDER: "mistral" },
      /FREE_MODEL_PROVIDER/,
    );
  });

  it("reads FREE_PROMPT_LIMIT as a number or unlimited (null)", async () => {
    expect(
      (await loadEnvWith({ FREE_PROMPT_LIMIT: "10" })).env.FREE_PROMPT_LIMIT,
    ).toBe(10);
    expect(
      (await loadEnvWith({ FREE_PROMPT_LIMIT: "unlimited" })).env
        .FREE_PROMPT_LIMIT,
    ).toBeNull();
  });

  it("rejects a FREE_PROMPT_LIMIT that is not a positive whole number", async () => {
    await expectInvalid({ FREE_PROMPT_LIMIT: "0" }, /FREE_PROMPT_LIMIT/);
    await expectInvalid({ FREE_PROMPT_LIMIT: "lots" }, /FREE_PROMPT_LIMIT/);
  });

  it("trims and lowercases FREE_UNLIMITED_EMAILS and drops blanks", async () => {
    const { env } = await loadEnvWith({
      FREE_UNLIMITED_EMAILS: " Admin@Example.TEST ,, other@example.test ,",
    });
    expect(env.FREE_UNLIMITED_EMAILS).toEqual([
      "admin@example.test",
      "other@example.test",
    ]);
  });
});
