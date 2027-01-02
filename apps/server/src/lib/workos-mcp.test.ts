import { afterEach, describe, expect, it, vi } from "vitest";

async function loadConfig(vars: Record<string, string>) {
  vi.resetModules();
  const logger = {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  };
  vi.doMock("~/lib/logger", () => ({ logger }));
  for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  const mod = await import("~/lib/workos-mcp");
  return { mod, logger };
}

const base = {
  WORKOS_API_KEY: "sk_test_fixture",
  WORKOS_ISSUER: "https://dex.authkit.example/",
  MCP_RESOURCE_URL: "https://api.dex.example/mcp/",
};

describe("getWorkosMcpConfig", () => {
  afterEach(() => {
    vi.doUnmock("~/lib/logger");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("normalizes the issuer origin and resource URL", async () => {
    const { mod } = await loadConfig(base);
    expect(mod.getWorkosMcpConfig()).toEqual({
      apiKey: "sk_test_fixture",
      issuer: "https://dex.authkit.example",
      resource: "https://api.dex.example/mcp",
    });
  });

  it("disables OAuth when only some WorkOS variables are set", async () => {
    const { mod, logger } = await loadConfig({
      WORKOS_API_KEY: "sk_test_fixture",
      WORKOS_ISSUER: "https://dex.authkit.example",
    });
    expect(mod.getWorkosMcpConfig()).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("together"),
    );
  });

  it("refuses a staging key in production", async () => {
    const { mod, logger } = await loadConfig({
      ...base,
      NODE_ENV: "production",
    });
    expect(mod.getWorkosMcpConfig()).toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("sk_live_"),
    );
  });

  it("accepts a live key in production", async () => {
    const { mod } = await loadConfig({
      ...base,
      NODE_ENV: "production",
      WORKOS_API_KEY: "sk_live_fixture",
    });
    expect(mod.getWorkosMcpConfig()?.issuer).toBe(
      "https://dex.authkit.example",
    );
  });

  it("rejects non-HTTPS or non-/mcp URLs", async () => {
    expect(
      (
        await loadConfig({
          ...base,
          WORKOS_ISSUER: "http://dex.authkit.example",
        })
      ).mod.getWorkosMcpConfig(),
    ).toBeUndefined();
    expect(
      (
        await loadConfig({
          ...base,
          MCP_RESOURCE_URL: "https://api.dex.example/other",
        })
      ).mod.getWorkosMcpConfig(),
    ).toBeUndefined();
  });
});
