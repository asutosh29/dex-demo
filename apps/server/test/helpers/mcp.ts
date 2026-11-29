import type { App } from "~/app";

/** Reads the JSON-RPC message from a JSON or single-event SSE response. */
export async function rpcMessage(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.startsWith("{")) return JSON.parse(text);
  const data = text.split("\n").find((line) => line.startsWith("data:"));
  if (!data) throw new Error(`No JSON-RPC message in response: ${text}`);
  return JSON.parse(data.slice("data:".length));
}

/**
 * Calls an MCP tool over `POST /mcp` with `apiKey` and returns the tool's
 * text payload (parsed as JSON when it is JSON) and whether it is an error.
 */
export async function callMcpTool<T = Record<string, unknown>>(
  app: App,
  apiKey: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ isError: boolean; body: T; text: string }> {
  const res = await app.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  if (res.status !== 200) {
    throw new Error(`MCP call failed: ${res.status} ${await res.text()}`);
  }
  const message = (await rpcMessage(res)) as {
    result?: { isError?: boolean; content: { text: string }[] };
    error?: unknown;
  };
  if (!message.result) {
    throw new Error(`MCP JSON-RPC error: ${JSON.stringify(message.error)}`);
  }
  const text = message.result.content[0].text;
  let body: T;
  try {
    body = JSON.parse(text) as T;
  } catch {
    body = text as T;
  }
  return { isError: message.result.isError ?? false, body, text };
}
