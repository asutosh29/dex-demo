import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { createSignedInUser } from "./helpers/auth";

const listCollections = (headers?: Headers) =>
  new Request("http://localhost/api/trpc/collections.getUserCollections", {
    headers,
  });

describe("tRPC auth", () => {
  it("rejects an anonymous request to a protected procedure", async () => {
    const app = await createApp();
    const res = await app.fetch(listCollections());
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { data: { code: string } } };
    expect(body.error.data.code).toBe("UNAUTHORIZED");
  });

  it("lets a signed-in test user call the same procedure", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const res = await app.fetch(listCollections(headers));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: { data: unknown[] } };
    expect(body.result.data).toEqual([]);
  });
});
