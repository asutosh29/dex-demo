import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "~/lib/logger";

function captureLines() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(...chunk.toString().split("\n").filter(Boolean));
      cb();
    },
  });
  return { stream, lines };
}

describe("logger redaction", () => {
  it("redacts cookies, authorization, API keys and secret fields at any depth", () => {
    const { stream, lines } = captureLines();
    const logger = createLogger({
      level: "info",
      environment: "production",
      destination: stream,
    });

    logger.info(
      {
        headers: {
          cookie: "session=abc123",
          authorization: "Bearer tok-1",
          "x-api-key": "dex_live_key",
        },
        apiKey: "sk-top-level",
        provider: { config: { key: "nested-key-value", label: "kept" } },
        user: { password: "hunter2", token: "t-1", secret: "s-1" },
        stored: { encryptedKey: "enc-1" },
      },
      "something happened",
    );

    expect(lines).toHaveLength(1);
    const raw = lines[0]!;
    for (const secret of [
      "session=abc123",
      "Bearer tok-1",
      "dex_live_key",
      "sk-top-level",
      "nested-key-value",
      "hunter2",
      "t-1",
      "s-1",
      "enc-1",
    ]) {
      expect(raw).not.toContain(secret);
    }
    const entry = JSON.parse(raw);
    expect(entry.provider.config.label).toBe("kept");
    expect(entry.headers.cookie).toBe("[Redacted]");
    expect(entry.provider.config.key).toBe("[Redacted]");
    expect(entry.service).toBe("dex-server");
    expect(entry.env).toBe("production");
  });
});
