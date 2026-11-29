import { describe, expect, it } from "vitest";
import { createApp } from "~/app";

describe("harness smoke", () => {
  it("GET /ping returns pong", async () => {
    const app = await createApp();
    const res = await app.fetch(new Request("http://localhost/ping"));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("pong");
  });
});
