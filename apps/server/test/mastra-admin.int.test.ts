import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "~/app";
import { createSignedInUser } from "./helpers/auth";
import { sendChat, signedInUserWithKey } from "./helpers/chat";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";
import { trpcQuery } from "./helpers/trpc";

const ADMIN_PASSWORD = vi.hoisted(() => {
  const password = "test-admin-password-0123456789abcdef";
  vi.stubEnv("MASTRA_ADMIN_PASSWORD", password);
  return password;
});

vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => scriptedModel([{ text: "hello from the mock" }]),
}));

beforeAll(() => {
  blockExternalFetch();
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const THREADS = "http://localhost/mastra/memory/threads?agentId=dex-agent";

function get(url: string, headers: Headers | Record<string, string> = {}) {
  return new Request(url, { headers });
}

describe("Mastra built-in routes with an admin password", () => {
  it("rejects an anonymous request", async () => {
    const app = await createApp();
    const res = await app.fetch(get(THREADS));
    expect(res.status).toBe(401);
  });

  it("rejects a normal user's session cookie", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const res = await app.fetch(get(THREADS, headers));
    expect([401, 403]).toContain(res.status);
  });

  it("reports the admin as Studio's current user only with the admin token", async () => {
    const app = await createApp();
    const url = "http://localhost/mastra/auth/capabilities";
    type Capabilities = { user?: { id: string } };

    const anon = (await (await app.fetch(get(url))).json()) as Capabilities;
    expect(anon.user).toBeUndefined();

    const admin = (await (
      await app.fetch(get(url, { Authorization: `Bearer ${ADMIN_PASSWORD}` }))
    ).json()) as Capabilities;
    expect(admin.user).toMatchObject({ id: "mastra-admin" });

    const wrong = (await (
      await app.fetch(get(url, { Authorization: "Bearer wrong" }))
    ).json()) as Capabilities;
    expect(wrong.user).toBeUndefined();
  });

  it("accepts the admin password as a bearer token", async () => {
    const app = await createApp();
    const res = await app.fetch(
      get(THREADS, { Authorization: `Bearer ${ADMIN_PASSWORD}` }),
    );
    expect(res.status).toBe(200);
  });

  it("accepts the admin password only as a header, not a query parameter", async () => {
    const app = await createApp();
    const url = `${THREADS}&apiKey=${encodeURIComponent(ADMIN_PASSWORD)}`;

    const queryOnly = await app.fetch(get(url));
    const withHeader = await app.fetch(
      get(url, { Authorization: `Bearer ${ADMIN_PASSWORD}` }),
    );

    expect(queryOnly.status).toBe(401);
    expect(withHeader.status).toBe(401);
  });

  it("rejects a wrong bearer token", async () => {
    const app = await createApp();
    const res = await app.fetch(
      get(THREADS, { Authorization: `Bearer ${ADMIN_PASSWORD}x` }),
    );
    expect(res.status).toBe(401);
  });

  it("requires the admin token even with the dev playground header", async () => {
    const app = await createApp();
    const res = await app.fetch(
      get(THREADS, { "x-mastra-dev-playground": "true" }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects anonymous tool execution and writes nothing", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();

    const res = await app.fetch(
      new Request(
        "http://localhost/mastra/agents/dex-agent/tools/create_collection/execute",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: { title: "Anonymous" },
            requestContext: { userId: user.id },
          }),
        },
      ),
    );

    expect(res.status).toBe(401);
    const collections = await trpcQuery<unknown[]>(
      app,
      headers,
      "collections.getUserCollections",
    );
    expect(collections).toEqual([]);
  });

  it("leaves /chat reachable without an admin token", async () => {
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);
    const { status, body } = await sendChat(app, headers, "hi");
    expect(status).toBe(200);
    expect(body).toContain("hello from the mock");
  });
});
