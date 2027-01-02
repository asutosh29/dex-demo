import type { Context, MiddlewareHandler } from "hono";
import { validateMcpApiKey } from "~/lib/mcp-auth";
import { getWorkosMcpConfig } from "~/lib/workos-mcp";
import { setLogUserId } from "~/lib/log-context";
import type { McpRequestContext } from "./context";
import { validateWorkosBearer } from "./workos-auth";

export const protectedResourcePath =
  "/.well-known/oauth-protected-resource/mcp";

export type McpContext = { Variables: McpRequestContext };

function reject(c: Context, message: string, invalidToken = false) {
  const workosMcp = getWorkosMcpConfig();
  if (workosMcp) {
    const metadata = new URL(protectedResourcePath, workosMcp.resource);
    const error = invalidToken ? ', error="invalid_token"' : "";
    c.header(
      "WWW-Authenticate",
      `Bearer resource_metadata="${metadata}"${error}`,
    );
  }

  return c.json(
    { jsonrpc: "2.0", error: { code: -32600, message }, id: null },
    { status: 401 },
  );
}

export const mcpAuthMiddleware: MiddlewareHandler<McpContext> = async (
  c,
  next,
) => {
  const authorization = c.req.header("Authorization");
  const apiKeyHeader = c.req.header("X-API-Key");
  const workosMcp = getWorkosMcpConfig();
  if (
    authorization &&
    /^Bearer(?:\s|$)/i.test(authorization) &&
    (workosMcp || !apiKeyHeader)
  ) {
    const token = /^Bearer +([^\s,]+)$/i.exec(authorization)?.[1];
    const actor =
      token && workosMcp && (await validateWorkosBearer(token, workosMcp));
    if (!actor) return reject(c, "Invalid or expired bearer token", true);
    c.set("actor", actor);
    setLogUserId(actor.userId);
    return next();
  }

  const apiKey = apiKeyHeader;
  if (!apiKey) return reject(c, "Invalid request: Missing X-API-Key header");

  const actor = await validateMcpApiKey(apiKey);
  if (!actor) return reject(c, "Invalid request: Invalid or expired API key");

  c.set("actor", actor);
  setLogUserId(actor.userId);
  return next();
};
