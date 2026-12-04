import { randomBytes } from "node:crypto";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { auth } from "~/lib/auth";
import { env } from "~/lib/env";
import {
  findActiveMcpPilotUser,
  getWorkosMcpPilot,
} from "~/lib/workos-mcp-pilot";

const connectPath = "/api/mcp/connect";
const cookieName = "dex_mcp_connect";
const lifetimeSeconds = 300;
const pending = new Map<
  string,
  { externalAuthId: string; expiresAt: number }
>();
const bodySchema = z.strictObject({
  externalAuthId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{16,200}$/)
    .optional(),
});
const completionSchema = z.object({ redirect_uri: z.url() });

export const workosConnect = new Hono().post(connectPath, async (c) => {
  const pilot = getWorkosMcpPilot();
  if (!pilot) return c.notFound();
  c.header("Cache-Control", "no-store");

  if (c.req.header("Origin") !== new URL(env.FRONTEND_URL).origin) {
    return c.json({ error: "Invalid connection origin" }, 403);
  }

  const body = bodySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success)
    return c.json({ error: "Invalid connection request" }, 400);

  const cookieOptions = {
    path: connectPath,
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: new URL(env.BACKEND_URL).protocol === "https:",
  };
  const browserId = getCookie(c, cookieName);
  const now = Date.now();

  if (body.data.externalAuthId) {
    for (const [key, request] of pending) {
      if (request.expiresAt <= now) pending.delete(key);
    }
    if (browserId) pending.delete(browserId);
    if (pending.size >= 1024) {
      return c.json({ error: "Try connecting again in a few minutes" }, 429);
    }

    const id = randomBytes(32).toString("base64url");
    pending.set(id, {
      externalAuthId: body.data.externalAuthId,
      expiresAt: now + lifetimeSeconds * 1000,
    });
    setCookie(c, cookieName, id, { ...cookieOptions, maxAge: lifetimeSeconds });
    return c.body(null, 204);
  }

  const request = browserId && pending.get(browserId);
  if (!request || request.expiresAt <= now) {
    return c.json({ error: "The connection request expired" }, 400);
  }

  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "Sign in to continue" }, 401);

  const activeUser =
    session.user.id === pilot.userId &&
    (await findActiveMcpPilotUser(session.user.id));
  if (!activeUser) return c.json({ error: "Use the active demo account" }, 403);

  // Claim the transaction once, after checking the current session.
  if (request.expiresAt <= Date.now() || !pending.delete(browserId)) {
    return c.json({ error: "The connection request expired" }, 400);
  }
  deleteCookie(c, cookieName, cookieOptions);

  try {
    const response = await fetch(
      "https://api.workos.com/authkit/oauth2/complete",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${pilot.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          external_auth_id: request.externalAuthId,
          user: activeUser,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (response.ok) {
      const { redirect_uri } = completionSchema.parse(await response.json());
      const destination = new URL(redirect_uri);
      const isAuthKitCallback =
        destination.pathname === "/oauth2/external/callback" ||
        (destination.pathname === "/oauth/authorize/complete" &&
          Boolean(destination.searchParams.get("state")));
      if (
        destination.origin === new URL(pilot.issuer).origin &&
        !destination.username &&
        !destination.password &&
        isAuthKitCallback
      ) {
        return c.json({ redirectUri: destination.href });
      }
    }
  } catch {
    // Vendor errors may contain the handoff ID; keep the response generic.
  }
  return c.json({ error: "WorkOS could not complete the connection" }, 502);
});
