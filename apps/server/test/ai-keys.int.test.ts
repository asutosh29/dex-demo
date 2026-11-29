import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { AI_PROVIDERS, SUPPORTED_MODELS } from "~/constants/models";
import { createSignedInUser } from "./helpers/auth";

const post = (path: string, headers: Headers, body: unknown) => {
  const h = new Headers(headers);
  h.set("content-type", "application/json");
  return new Request(`http://localhost/api/trpc/${path}`, {
    method: "POST",
    headers: h,
    body: JSON.stringify(body),
  });
};

describe("AI provider keys", () => {
  it("stores a key for every catalogue provider and lists without key material", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const providers = [...new Set(SUPPORTED_MODELS.map((m) => m.provider))];
    expect(providers.length).toBeGreaterThan(0);

    for (const provider of providers) {
      expect(AI_PROVIDERS).toContain(provider);
      const res = await app.fetch(
        post("aiKeys.store", headers, { provider, key: "sk-test-secret" }),
      );
      expect(res.status).toBe(200);
    }

    const res = await app.fetch(
      new Request("http://localhost/api/trpc/aiKeys.list", { headers }),
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("sk-test-secret");
    const body = JSON.parse(text) as {
      result: { data: { provider: string }[] };
    };
    expect(body.result.data.map((k) => k.provider).sort()).toEqual(
      [...providers].sort(),
    );
  });

  it("rejects an unknown provider", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const res = await app.fetch(
      post("aiKeys.store", headers, { provider: "nope", key: "x" }),
    );
    expect(res.status).toBe(400);
  });
});
