import { describe, expect, it } from "vitest";
import { createApp, type App } from "~/app";
import { createSignedInUser } from "./helpers/auth";

async function call(
  app: App,
  headers: Headers,
  kind: "query" | "mutation",
  path: string,
  input?: unknown,
) {
  const h = new Headers(headers);
  let req: Request;
  if (kind === "mutation") {
    h.set("Content-Type", "application/json");
    req = new Request(`http://localhost/api/trpc/${path}`, {
      method: "POST",
      headers: h,
      body: JSON.stringify(input ?? {}),
    });
  } else {
    const q = encodeURIComponent(JSON.stringify(input ?? {}));
    req = new Request(`http://localhost/api/trpc/${path}?input=${q}`, {
      headers: h,
    });
  }
  const res = await app.fetch(req);
  // Untyped tRPC JSON at the HTTP boundary; each test asserts the shape it needs.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  return { status: res.status, data: json.result?.data, error: json.error };
}

async function twoUsers() {
  const app = await createApp();
  const a = await createSignedInUser({ name: "Ada" });
  const b = await createSignedInUser({ name: "Bob" });
  return { app, a, b };
}

describe("threads router", () => {
  it("creates a thread with the given title", async () => {
    const { app, a } = await twoUsers();
    const r = await call(app, a.headers, "mutation", "threads.create", {
      title: "Hello",
    });
    expect(r.status).toBe(200);
    expect(r.data.threadId).toEqual(expect.any(String));
    expect(r.data.title).toBe("Hello");
  });

  it("lists only the caller's threads", async () => {
    const { app, a, b } = await twoUsers();
    const mine = await call(app, a.headers, "mutation", "threads.create", {
      title: "mine",
    });
    await call(app, b.headers, "mutation", "threads.create", {
      title: "theirs",
    });
    const r = await call(app, a.headers, "query", "threads.list", {});
    expect(r.status).toBe(200);
    expect(r.data.threads.map((t: { id: string }) => t.id)).toEqual([
      mine.data.threadId,
    ]);
    expect(r.data.threads[0].resourceId).toBe(a.user.id);
    expect(r.data.total).toBe(1);
  });

  it("returns empty history for an owned thread and creates a missing one", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {});
    const owned = await call(app, a.headers, "query", "threads.getHistory", {
      threadId: t.data.threadId,
    });
    expect(owned.data).toEqual({ messages: [] });

    const fresh = `thread-not-yet-created-${Date.now()}`;
    const missing = await call(app, a.headers, "query", "threads.getHistory", {
      threadId: fresh,
    });
    expect(missing.data).toEqual({ messages: [] });
    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(list.data.threads.map((x: { id: string }) => x.id)).toContain(fresh);
  });

  it("renames by cloning under a new id and removing the old thread", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {
      title: "old",
    });
    const r = await call(app, a.headers, "mutation", "threads.rename", {
      threadId: t.data.threadId,
      title: "new",
    });
    expect(r.status).toBe(200);
    expect(r.data.title).toBe("new");
    expect(r.data.id).not.toBe(t.data.threadId);
    expect(r.data.resourceId).toBe(a.user.id);
    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(list.data.threads.map((x: { id: string }) => x.id)).toEqual([
      r.data.id,
    ]);
  });

  it("deletes an owned thread", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {});
    const r = await call(app, a.headers, "mutation", "threads.delete", {
      threadId: t.data.threadId,
    });
    expect(r.data).toEqual({ success: true });
    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(list.data.threads).toEqual([]);
  });

  it("rejects history/rename/delete of another user's thread as UNAUTHORIZED", async () => {
    const { app, a, b } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {
      title: "private",
    });
    const threadId = t.data.threadId;

    const hist = await call(app, b.headers, "query", "threads.getHistory", {
      threadId,
    });
    expect(hist.error.data.code).toBe("UNAUTHORIZED");
    expect(hist.error.message).toBe(
      "You do not have permission to view this thread",
    );
    const ren = await call(app, b.headers, "mutation", "threads.rename", {
      threadId,
      title: "x",
    });
    expect(ren.error.data.code).toBe("UNAUTHORIZED");
    expect(ren.error.message).toBe(
      "You do not have permission to modify this thread",
    );
    const del = await call(app, b.headers, "mutation", "threads.delete", {
      threadId,
    });
    expect(del.error.data.code).toBe("UNAUTHORIZED");
    expect(del.error.message).toBe(
      "You do not have permission to delete this thread",
    );

    const still = await call(app, a.headers, "query", "threads.list", {});
    expect(still.data.threads.map((x: { id: string }) => x.id)).toEqual([
      threadId,
    ]);
  });

  it("returns NOT_FOUND when renaming or deleting a missing thread", async () => {
    const { app, a } = await twoUsers();
    const ren = await call(app, a.headers, "mutation", "threads.rename", {
      threadId: "nope",
      title: "x",
    });
    expect(ren.error.data.code).toBe("NOT_FOUND");
    expect(ren.error.message).toBe("Thread not found");
    const del = await call(app, a.headers, "mutation", "threads.delete", {
      threadId: "nope",
    });
    expect(del.error.data.code).toBe("NOT_FOUND");
  });
});
