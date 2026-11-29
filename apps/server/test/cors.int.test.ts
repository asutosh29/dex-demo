import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { auth } from "~/lib/auth";

// From .env.test.
const FRONTEND = "http://localhost:5173";
const STUDIO = "http://localhost:3002";

function preflight(path: string, origin: string, headers = "content-type") {
  return new Request(`http://localhost${path}`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": headers,
    },
  });
}

describe("CORS", () => {
  it("does not allow the Studio origin on tRPC", async () => {
    const app = await createApp();
    const res = await app.fetch(preflight("/api/trpc/items.create", STUDIO));
    expect(res.headers.get("access-control-allow-origin")).not.toBe(STUDIO);
  });

  it("allows the Studio origin on /mastra with credentials (Studio always sends them)", async () => {
    const app = await createApp();
    const res = await app.fetch(
      preflight(
        "/mastra/agents/dex-agent/generate",
        STUDIO,
        "authorization,content-type,x-mastra-client-type",
      ),
    );
    expect(res.headers.get("access-control-allow-origin")).toBe(STUDIO);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(
      res.headers.get("access-control-allow-headers")?.toLowerCase(),
    ).toContain("authorization");
  });

  it("does not allow the frontend origin on /mastra", async () => {
    const app = await createApp();
    const res = await app.fetch(preflight("/mastra/agents", FRONTEND));
    expect(res.headers.get("access-control-allow-origin")).not.toBe(FRONTEND);
  });

  it.each(["/api/trpc/items.create", "/chat"])(
    "gives the frontend credentialed CORS on %s",
    async (path) => {
      const app = await createApp();
      const res = await app.fetch(preflight(path, FRONTEND));
      expect(res.headers.get("access-control-allow-origin")).toBe(FRONTEND);
      expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    },
  );

  // Better Auth skips its origin check when NODE_ENV is "test", so ask its
  // own matcher instead of sending a cross-origin request.
  it("Better Auth does not trust the Studio origin", async () => {
    const ctx = await auth.$context;
    expect(ctx.isTrustedOrigin(STUDIO)).toBe(false);
    expect(ctx.isTrustedOrigin(FRONTEND)).toBe(true);
  });
});
