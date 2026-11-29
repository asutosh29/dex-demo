import { Writable } from "node:stream";
import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "~/app";
import { createLogger } from "~/lib/logger";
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

/** Reads the JSON-RPC message from a JSON or single-event SSE response. */
async function rpcMessage(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.startsWith("{")) return JSON.parse(text);
  const data = text.split("\n").find((line) => line.startsWith("data:"));
  if (!data) throw new Error(`No JSON-RPC message in response: ${text}`);
  return JSON.parse(data.slice("data:".length));
}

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
      expect(res.status).toBe(200);
      const message = (await rpcMessage(res)) as {
        result: { content: { text: string }[] };
      };
      expect(JSON.parse(message.result.content[0].text)).toMatchObject({
        echoedMessage: "hi",
        actorType: "api_key",
        actorMode: mode,
      });
    },
  );

  it("logs no part of the API key", async () => {
    const output: string[] = [];
    const destination = new Writable({
      write(chunk, _enc, cb) {
        output.push(chunk.toString());
        cb();
      },
    });
    const logger = createLogger({
      level: "debug",
      environment: "test",
      destination,
    });
    const consoleMethods = ["log", "info", "debug", "warn", "error"] as const;
    const spies = consoleMethods.map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        output.push(args.map((a) => inspect(a)).join(" "));
      }),
    );

    try {
      const app = await createApp({ logger });
      const { user } = await createSignedInUser();
      const { key } = await createMcpApiKey(user.id);
      output.length = 0; // only the MCP request's output
      const res = await app.fetch(echo(key));
      expect(res.status).toBe(200);

      const captured = output.join("\n");
      expect(captured.length).toBeGreaterThan(0);
      for (let i = 0; i + 8 <= key.length; i++) {
        expect(captured).not.toContain(key.slice(i, i + 8));
      }
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
