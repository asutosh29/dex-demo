import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "~/app";
import { sendChat, signedInUserWithKey } from "./helpers/chat";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";

// Empty, not undefined: deleting the var would let dotenv reload it from a
// developer .env file.
vi.hoisted(() => vi.stubEnv("MASTRA_ADMIN_PASSWORD", ""));

vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => scriptedModel([{ text: "hello from the mock" }]),
}));

describe("Mastra without an admin password", () => {
  beforeAll(() => {
    blockExternalFetch();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("does not register the built-in routes", async () => {
    const app = await createApp();
    const res = await app.fetch(
      new Request("http://localhost/mastra/memory/threads?agentId=dex-agent"),
    );
    expect(res.status).toBe(404);
  });

  it("still serves /chat", async () => {
    const app = await createApp();
    const { headers } = await signedInUserWithKey(app);
    const { status, body } = await sendChat(app, headers, "hi");
    expect(status).toBe(200);
    expect(body).toContain("hello from the mock");
  });
});
