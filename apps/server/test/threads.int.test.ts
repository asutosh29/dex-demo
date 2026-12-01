import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp, type App } from "~/app";
import { mastra } from "~/mastra/index";
import { createSignedInUser } from "./helpers/auth";

async function memory() {
  const m = await mastra.getAgent("dexAgent").getMemory();
  if (!m) throw new Error("Dex agent has no memory");
  return m;
}

/** Stores plain user text messages in a thread, oldest first. */
async function seedMessages(threadId: string, userId: string, texts: string[]) {
  const mem = await memory();
  const base = Date.now();
  await mem.saveMessages({
    messages: texts.map((text, i) => ({
      id: randomUUID(),
      threadId,
      resourceId: userId,
      role: "user" as const,
      createdAt: new Date(base + i),
      content: { format: 2 as const, parts: [{ type: "text" as const, text }] },
    })),
  });
}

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

  it("returns empty history for an owned thread", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {});
    const owned = await call(app, a.headers, "query", "threads.getHistory", {
      threadId: t.data.threadId,
    });
    expect(owned.data).toEqual({ messages: [] });
  });

  it("returns THREAD_NOT_FOUND for an unknown thread's history and creates nothing", async () => {
    const { app, a } = await twoUsers();
    const unknown = `thread-never-created-${Date.now()}`;
    const r = await call(app, a.headers, "query", "threads.getHistory", {
      threadId: unknown,
    });
    expect(r.status).toBe(404);
    expect(r.error.data.code).toBe("THREAD_NOT_FOUND");
    expect(r.error.message).toBe("Thread not found");
    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(list.data.threads).toEqual([]);
    expect(
      await (await memory()).getThreadById({ threadId: unknown }),
    ).toBeNull();
  });

  it("renames in place: same id, history and messages unchanged", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {
      title: "old",
    });
    const threadId = t.data.threadId;
    await seedMessages(threadId, a.user.id, ["first", "second"]);
    const before = await call(app, a.headers, "query", "threads.getHistory", {
      threadId,
    });
    expect(before.data.messages).toHaveLength(2);

    const r = await call(app, a.headers, "mutation", "threads.rename", {
      threadId,
      title: "new",
    });
    expect(r.status).toBe(200);
    expect(r.data.id).toBe(threadId);
    expect(r.data.title).toBe("new");
    expect(r.data.resourceId).toBe(a.user.id);

    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(
      list.data.threads.map((x: { id: string; title: string }) => [
        x.id,
        x.title,
      ]),
    ).toEqual([[threadId, "new"]]);
    const after = await call(app, a.headers, "query", "threads.getHistory", {
      threadId,
    });
    expect(after.data).toEqual(before.data);
  });

  it("deletes the thread and its messages; deleting or reading again is THREAD_NOT_FOUND", async () => {
    const { app, a } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {});
    const threadId = t.data.threadId;
    await seedMessages(threadId, a.user.id, ["hello"]);

    const r = await call(app, a.headers, "mutation", "threads.delete", {
      threadId,
    });
    expect(r.data).toEqual({ success: true });

    const list = await call(app, a.headers, "query", "threads.list", {});
    expect(list.data.threads).toEqual([]);
    const hist = await call(app, a.headers, "query", "threads.getHistory", {
      threadId,
    });
    expect(hist.error.data.code).toBe("THREAD_NOT_FOUND");
    const again = await call(app, a.headers, "mutation", "threads.delete", {
      threadId,
    });
    expect(again.status).toBe(404);
    expect(again.error.data.code).toBe("THREAD_NOT_FOUND");

    const store = await (await memory()).storage.getStore("memory");
    const { messages } = await store!.listMessages({ threadId });
    expect(messages).toEqual([]);
  });

  it("answers another user's thread exactly like a missing one for get, rename and delete", async () => {
    const { app, a, b } = await twoUsers();
    const t = await call(app, a.headers, "mutation", "threads.create", {
      title: "private",
    });
    const threadId = t.data.threadId;
    await seedMessages(threadId, a.user.id, ["secret"]);
    const missing = "thread-that-does-not-exist";

    const attempts = [
      ["query", "threads.getHistory", {}],
      ["mutation", "threads.rename", { title: "x" }],
      ["mutation", "threads.delete", {}],
    ] as const;
    for (const [kind, path, extra] of attempts) {
      const foreign = await call(app, b.headers, kind, path, {
        threadId,
        ...extra,
      });
      const absent = await call(app, b.headers, kind, path, {
        threadId: missing,
        ...extra,
      });
      expect(foreign.status, path).toBe(404);
      expect(foreign.error.data.code, path).toBe("THREAD_NOT_FOUND");
      expect(foreign.error.message, path).toBe("Thread not found");
      expect(absent.status, path).toBe(foreign.status);
      expect(absent.error.data.code, path).toBe(foreign.error.data.code);
      expect(absent.error.message, path).toBe(foreign.error.message);
    }

    const still = await call(app, a.headers, "query", "threads.list", {});
    expect(
      still.data.threads.map((x: { id: string; title: string }) => [
        x.id,
        x.title,
      ]),
    ).toEqual([[threadId, "private"]]);
    const hist = await call(app, a.headers, "query", "threads.getHistory", {
      threadId,
    });
    expect(hist.data.messages).toHaveLength(1);
  });
});
