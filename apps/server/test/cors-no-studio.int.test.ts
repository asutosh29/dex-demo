import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "~/app";

// Empty, not undefined: deleting the var would let dotenv reload it from a
// developer .env file.
vi.hoisted(() => vi.stubEnv("MASTRA_STUDIO_URL", ""));

afterAll(() => vi.unstubAllEnvs());

describe("without MASTRA_STUDIO_URL", () => {
  it("boots and allows no origin on /mastra", async () => {
    const app = await createApp();

    const ping = await app.fetch(new Request("http://localhost/ping"));
    expect(ping.status).toBe(200);

    const res = await app.fetch(
      new Request("http://localhost/mastra/agents", {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:3002",
          "Access-Control-Request-Method": "GET",
        },
      }),
    );
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
