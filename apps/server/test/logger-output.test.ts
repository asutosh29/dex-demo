import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function emitLogs(
  env: Record<string, string | undefined>,
  fixture = "test/fixtures/emit-logs.ts",
) {
  return execFileSync(path.join(root, "node_modules/.bin/tsx"), [fixture], {
    cwd: root,
    // eslint-disable-next-line no-restricted-properties -- child inherits the test env
    env: { ...process.env, LOG_LEVEL: undefined, ...env },
    encoding: "utf8",
  });
}

describe("logger output by environment", () => {
  it("writes redacted JSON lines from both the app and Mastra in production, at info", () => {
    const out = emitLogs({ NODE_ENV: "production" });
    const lines = out
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));

    expect(lines.map((l) => l.msg)).toEqual(["app line", "mastra line"]);
    for (const line of lines) {
      expect(line).toMatchObject({
        level: 30,
        service: "dex-server",
        env: "production",
      });
    }
    expect(lines[1].logger).toBe("mastra");
    expect(out).not.toContain("app-secret");
    expect(out).not.toContain("mastra-secret");
  });

  it("writes human-readable lines in development, at debug", () => {
    const out = emitLogs({ NODE_ENV: "development" });

    expect(() => JSON.parse(out.split("\n")[0]!)).toThrow();
    expect(out).toContain("app line");
    expect(out).toContain("mastra line");
    expect(out).toContain("app debug line");
    expect(out).not.toContain("app-secret");
    expect(out).not.toContain("mastra-secret");
  });

  it("honours LOG_LEVEL", () => {
    const out = emitLogs({ NODE_ENV: "production", LOG_LEVEL: "warn" });
    expect(out.trim()).toBe("");
  });

  it("puts the request ID on app and Mastra lines written during a request", () => {
    const out = emitLogs(
      { NODE_ENV: "production" },
      "test/fixtures/emit-request-logs.ts",
    );
    const lines = out
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));

    // The two loggers write through separate streams, so order is not fixed.
    expect(lines.map((l) => l.msg).sort()).toEqual([
      "app line in request",
      "mastra line in request",
    ]);
    for (const line of lines) {
      expect(line).toMatchObject({ requestId: "req-fixture" });
    }
  });
});
