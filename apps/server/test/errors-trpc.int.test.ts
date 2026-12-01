import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type App } from "~/app";
import { db } from "~/db/client";
import { userCollectionsTable } from "~/db/schema";
import { collectionService } from "~/services/collection.service";
import { createSignedInUser } from "./helpers/auth";
import { captureLogger, LEVEL, type LogLine } from "./helpers/logs";
import { trpcMutation } from "./helpers/trpc";

type TrpcErrorBody = {
  error: {
    message: string;
    data: {
      code: string;
      httpStatus: number;
      details?: unknown;
      stack?: string;
    };
  };
};

async function call(
  app: App,
  path: string,
  {
    headers,
    input,
    method = "GET",
  }: {
    headers?: Headers;
    input?: unknown;
    method?: "GET" | "POST";
  } = {},
) {
  const h = new Headers(headers);
  let url = `http://localhost/api/trpc/${path}`;
  let body: string | undefined;
  if (method === "POST") {
    h.set("Content-Type", "application/json");
    body = JSON.stringify(input);
  } else if (input !== undefined) {
    url += `?input=${encodeURIComponent(JSON.stringify(input))}`;
  }
  const res = await app.fetch(new Request(url, { method, headers: h, body }));
  return { status: res.status, text: await res.text() };
}

const parse = (text: string) => JSON.parse(text) as TrpcErrorBody;
const errorLines = (lines: LogLine[]) =>
  lines.filter((l) => l.level >= LEVEL.error);

/** An owner's collection plus a member of it and a stranger to it. */
async function seed(app: App) {
  const owner = await createSignedInUser();
  const member = await createSignedInUser();
  const stranger = await createSignedInUser();
  const collection = await trpcMutation<{ id: string }>(
    app,
    owner.headers,
    "collections.create",
    { title: "Shared" },
  );
  await db.insert(userCollectionsTable).values({
    userId: member.user.id,
    collectionId: collection.id,
    role: "member",
  });
  return { owner, member, stranger, collection };
}

afterEach(() => vi.restoreAllMocks());

describe("tRPC domain errors", () => {
  it("rejects an anonymous call with UNAUTHORIZED", async () => {
    const app = await createApp();
    const { status, text } = await call(app, "collections.getUserCollections");

    expect(status).toBe(401);
    expect(parse(text).error.data.code).toBe("UNAUTHORIZED");
  });

  it("rejects a member without the permission with FORBIDDEN and the domain code", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const { member, collection } = await seed(app);

    const { status, text } = await call(app, "collections.update", {
      headers: member.headers,
      method: "POST",
      input: { id: collection.id, title: "Renamed" },
    });

    expect(status).toBe(403);
    const { error } = parse(text);
    expect(error.data).toMatchObject({
      code: "FORBIDDEN",
      httpStatus: 403,
      details: { action: "collection:update" },
    });
    expect(error.message).toBe("You don't have permission to do that");
    expect(errorLines(lines)).toEqual([]);
    expect(lines).toContainEqual(
      expect.objectContaining({ level: LEVEL.warn, code: "FORBIDDEN" }),
    );
  });

  it("answers a missing and an inaccessible collection identically with NOT_FOUND", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const { stranger, collection } = await seed(app);

    const missing = await call(app, "collections.get", {
      headers: stranger.headers,
      input: { id: randomUUID() },
    });
    const foreign = await call(app, "collections.get", {
      headers: stranger.headers,
      input: { id: collection.id },
    });

    expect(missing.status).toBe(404);
    expect(foreign.status).toBe(404);
    const missingError = parse(missing.text).error;
    const foreignError = parse(foreign.text).error;
    expect(missingError.data.code).toBe("COLLECTION_NOT_FOUND");
    expect(foreignError.data.code).toBe("COLLECTION_NOT_FOUND");
    expect(foreignError.message).toBe(missingError.message);
    expect(errorLines(lines)).toEqual([]);
    expect(lines.filter((l) => l.code === "COLLECTION_NOT_FOUND")).toEqual([
      expect.objectContaining({ level: LEVEL.debug }),
      expect.objectContaining({ level: LEVEL.debug }),
    ]);
  });

  it("rejects invalid input with BAD_REQUEST", async () => {
    const { logger, lines } = captureLogger();
    const app = await createApp({ logger });
    const { owner, collection } = await seed(app);

    const { status, text } = await call(app, "collections.update", {
      headers: owner.headers,
      method: "POST",
      input: { id: collection.id, title: "" },
    });

    expect(status).toBe(400);
    expect(parse(text).error.data.code).toBe("BAD_REQUEST");
    expect(errorLines(lines)).toEqual([]);
  });

  it("hides an unexpected failure behind a generic INTERNAL_SERVER_ERROR and logs it once", async () => {
    const { logger, lines, raw } = captureLogger();
    const app = await createApp({ logger });
    const { owner } = await seed(app);
    vi.spyOn(collectionService, "getUserCollections").mockRejectedValueOnce(
      new Error("connect ECONNREFUSED db-internal-host:5432"),
    );

    const res = await app.fetch(
      new Request("http://localhost/api/trpc/collections.getUserCollections", {
        headers: new Headers([
          ...owner.headers.entries(),
          ["X-Request-Id", "req-boom-1"],
        ]),
      }),
    );
    const text = await res.text();

    expect(res.status).toBe(500);
    const { error } = parse(text);
    expect(error.data.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("Internal server error");
    expect(error.data.stack).toBeUndefined();
    expect(text).not.toContain("db-internal-host");
    expect(text).not.toContain("ECONNREFUSED");

    const errors = errorLines(lines);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ requestId: "req-boom-1" });
    expect(raw.join("\n")).toContain("db-internal-host");
  });
});
