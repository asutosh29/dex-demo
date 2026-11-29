import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { createMcpApiKey, createSignedInUser } from "./helpers/auth";

const echo = (apiKey?: string) => {
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  });
  if (apiKey !== undefined) headers.set("X-API-Key", apiKey);
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "test_echo", arguments: { message: "hi" } },
    }),
  });
};

type McpError = { error: { message: string } };

describe("MCP API-key auth", () => {
  it("rejects a request without X-API-Key", async () => {
    const app = await createApp();
    const res = await app.fetch(echo());
    expect(res.status).toBe(401);
    expect(((await res.json()) as McpError).error.message).toMatch(
      /Missing X-API-Key/,
    );
  });

  it("rejects an invalid key", async () => {
    const app = await createApp();
    const res = await app.fetch(echo("not-a-real-key"));
    expect(res.status).toBe(401);
    expect(((await res.json()) as McpError).error.message).toMatch(
      /Invalid or expired/,
    );
  });

  it.each(["full_access", "collection_specific"] as const)(
    "accepts a valid %s key created by the helper",
    async (mode) => {
      const app = await createApp();
      const { user } = await createSignedInUser();
      const { key } = await createMcpApiKey(user.id, { mode });

      const res = await app.fetch(echo(key));
      // Past the auth middleware: no 401 and none of its error messages.
      // TODO(#7): the debug middleware in app.ts consumes JSON request bodies,
      // so the MCP transport currently answers -32700. Once #7 removes it,
      // assert a 200 `tools/call` result with `actorMode: mode` instead.
      expect(res.status).not.toBe(401);
      expect(await res.text()).not.toMatch(/X-API-Key|Invalid or expired/);
    },
  );
});
