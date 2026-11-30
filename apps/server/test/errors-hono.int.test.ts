import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type App } from "~/app";
import { waitlistService } from "~/services/waitlist.service";
import { createSignedInUser } from "./helpers/auth";
import { captureLogger, LEVEL, type LogLine } from "./helpers/logs";

/** The dummy webhook token from `.env.test`. */
const TOKEN = "test-grist-webhook-token";

async function approve(
  app: App,
  body: unknown,
  {
    token = TOKEN,
    requestId,
  }: { token?: string | null; requestId?: string } = {},
) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token !== null) headers.set("Authorization", token);
  if (requestId) headers.set("X-Request-Id", requestId);
  const res = await app.fetch(
    new Request("http://localhost/waitlist/approve", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) as unknown };
}

const errorLines = (lines: LogLine[]) =>
  lines.filter((l) => l.level >= LEVEL.error);

afterEach(() => vi.restoreAllMocks());

describe("waitlist webhook errors", () => {
  it("rejects a wrong or missing token with 401 UNAUTHORIZED, logged at warn", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });

    const wrong = await approve(app, [], { token: "nope" });
    const missing = await approve(app, [], { token: null });

    for (const res of [wrong, missing]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: "UNAUTHORIZED", message: expect.any(String) },
      });
    }
    expect(errorLines(lines)).toEqual([]);
    expect(lines.filter((l) => l.code === "UNAUTHORIZED")).toEqual([
      expect.objectContaining({ level: LEVEL.warn }),
      expect.objectContaining({ level: LEVEL.warn }),
    ]);
  });

  it.each([
    ["a body that isn't JSON", "{not json"],
    ["a body that isn't a list", { name: "Ada", email: "ada@example.com" }],
    ["an event without an email", [{ name: "Ada", approve: true }]],
  ])("rejects %s with 400 INVALID_INPUT", async (_case, body) => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });

    const res = await approve(app, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: "INVALID_INPUT", message: expect.any(String) },
    });
    expect(errorLines(lines)).toEqual([]);
  });

  it("reports unknown emails with 404 WAITLIST_USER_NOT_FOUND and the emails", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const email = `nobody-${randomUUID()}@example.com`;

    const res = await approve(app, [{ name: "Nobody", email, approve: false }]);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: "WAITLIST_USER_NOT_FOUND",
        message: expect.stringContaining(email),
        details: { emails: [email] },
      },
    });
    expect(errorLines(lines)).toEqual([]);
    expect(lines).toContainEqual(
      expect.objectContaining({
        level: LEVEL.debug,
        code: "WAITLIST_USER_NOT_FOUND",
      }),
    );
  });

  it("still processes a valid batch", async () => {
    const app = await createApp();
    const { user } = await createSignedInUser();

    const res = await approve(app, [
      { name: user.name, email: user.email, approve: false },
    ]);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ processed: 1, approved: 0, rejected: 1 });
  });

  it("hides an unexpected failure behind a generic 500 and logs it once", async () => {
    const { logger, lines, raw } = captureLogger();
    const app = await createApp({ logger });
    vi.spyOn(waitlistService, "processApprovals").mockRejectedValueOnce(
      new Error("SMTP relay smtp-internal-host rejected credentials"),
    );

    const res = await approve(
      app,
      [{ name: "Ada", email: "ada@example.com", approve: true }],
      { requestId: "req-webhook-boom" },
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });
    expect(res.text).not.toContain("smtp-internal-host");

    const errors = errorLines(lines);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ requestId: "req-webhook-boom" });
    expect(raw.join("\n")).toContain("smtp-internal-host");
  });
});
