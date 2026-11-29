import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createApp } from "~/app";
import { createLogger } from "~/lib/logger";
import { requestLogging } from "~/lib/request-logger";
import { createMcpApiKey, createSignedInUser } from "./helpers/auth";

function captureLogger() {
  const lines: Record<string, unknown>[] = [];
  const raw: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      for (const line of chunk.toString().split("\n").filter(Boolean)) {
        raw.push(line);
        lines.push(JSON.parse(line));
      }
      cb();
    },
  });
  const logger = createLogger({
    level: "debug",
    environment: "test",
    destination,
  });
  return { logger, lines, raw };
}

const accessLines = (lines: Record<string, unknown>[]) =>
  lines.filter((l) => l.msg === "request completed");

describe("request access log", () => {
  it("emits exactly one access line with method, route, status and duration, without headers or body", async () => {
    const { logger, lines, raw } = captureLogger();
    const app = await createApp({ logger });

    const res = await app.fetch(
      new Request("http://localhost/waitlist/approve", {
        method: "POST",
        headers: {
          cookie: "better-auth.session_token=cookie-secret",
          authorization: "Bearer header-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({ marker: "body-secret" }),
      }),
    );
    expect(res.status).toBe(401);

    const access = accessLines(lines);
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({
      level: 30,
      method: "POST",
      route: "/waitlist/approve",
      status: 401,
    });
    expect(typeof access[0]!.durationMs).toBe("number");
    expect(typeof access[0]!.requestId).toBe("string");

    const all = raw.join("\n");
    for (const s of ["cookie-secret", "header-secret", "body-secret"]) {
      expect(all).not.toContain(s);
    }
  });

  it("honours an incoming X-Request-Id on the access line and the response", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });

    const res = await app.fetch(
      new Request("http://localhost/ping", {
        headers: { "X-Request-Id": "req-from-proxy-42" },
      }),
    );

    expect(res.headers.get("X-Request-Id")).toBe("req-from-proxy-42");
    const access = accessLines(lines);
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({
      requestId: "req-from-proxy-42",
      route: "/ping",
      status: 200,
    });
  });

  it("puts the request ID on logs written during the request", async () => {
    const { logger, lines } = captureLogger();
    const app = new Hono();
    app.use("*", ...requestLogging(logger));
    app.get("/work", (c) => {
      c.get("logger").info({ thing: 1 }, "doing work");
      return c.text("ok");
    });

    await app.fetch(
      new Request("http://localhost/work", {
        headers: { "X-Request-Id": "req-7" },
      }),
    );

    const work = lines.find((l) => l.msg === "doing work");
    expect(work).toMatchObject({ requestId: "req-7" });
    expect(accessLines(lines)[0]).toMatchObject({ requestId: "req-7" });
  });

  it("puts the request ID on logs written through the root logger during the request", async () => {
    const { logger, lines } = captureLogger();
    const app = new Hono();
    app.use("*", ...requestLogging(logger));
    app.get("/work", async (c) => {
      await Promise.resolve();
      logger.info("root logger work");
      return c.text("ok");
    });

    await app.fetch(
      new Request("http://localhost/work", {
        headers: { "X-Request-Id": "req-8" },
      }),
    );

    expect(lines.find((l) => l.msg === "root logger work")).toMatchObject({
      requestId: "req-8",
    });
    logger.info("outside any request");
    expect(
      lines.find((l) => l.msg === "outside any request"),
    ).not.toHaveProperty("requestId");
  });

  it("includes the user ID on an authenticated tRPC request's access line", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const { user, headers } = await createSignedInUser();

    const res = await app.fetch(
      new Request("http://localhost/api/trpc/collections.getUserCollections", {
        headers,
      }),
    );
    expect(res.status).toBe(200);

    const access = accessLines(lines);
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({ status: 200, userId: user.id });
  });

  it("includes the key owner's user ID on an authenticated /mcp request's access line", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const { user } = await createSignedInUser();
    const { key } = await createMcpApiKey(user.id);

    const res = await app.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "X-API-Key": key,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "test_echo", arguments: { message: "hi" } },
        }),
      }),
    );
    expect(res.status).toBe(200);
    await res.text();

    const access = accessLines(lines);
    expect(access).toHaveLength(1);
    expect(access[0]).toMatchObject({ status: 200, userId: user.id });
  });
});
