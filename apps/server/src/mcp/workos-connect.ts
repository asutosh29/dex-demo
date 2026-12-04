import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { auth } from "~/lib/auth";
import { env } from "~/lib/env";
import { findActiveUser, getWorkosMcpPilot } from "~/lib/workos-mcp-pilot";
import { isMcpWriteScope, McpScopes } from "./scopes";
import {
  buildWorkosGrantOption,
  listWorkosUserCollections,
  maxWorkosGrantCollections,
  validateWorkosGrantSelection,
} from "./workos-consent";

const connectPath = "/api/mcp/connect";
const cookieName = "dex_mcp_connect";
const lifetimeSeconds = 300;
const pending = new Map<
  string,
  { externalAuthId: string; expiresAt: number }
>();

const startSchema = z.strictObject({
  externalAuthId: z.string().regex(/^[A-Za-z0-9_-]{16,200}$/),
});
const completeSchema = z.strictObject({
  collections: z
    .array(
      z.strictObject({
        id: z.uuid(),
        scopes: z.array(z.string().min(1).max(50)).min(1).max(McpScopes.length),
      }),
    )
    .min(1)
    .max(maxWorkosGrantCollections),
});
const bodySchema = z.union([startSchema, completeSchema]);
const completionSchema = z.object({ redirect_uri: z.url() });
const expired = "The connection request expired";

function cookieOptions() {
  return {
    path: connectPath,
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: new URL(env.BACKEND_URL).protocol === "https:",
  };
}

function getPending(c: Context) {
  const browserId = getCookie(c, cookieName);
  if (!browserId) return undefined;
  const request = pending.get(browserId);
  if (!request || request.expiresAt <= Date.now()) {
    pending.delete(browserId);
    return undefined;
  }
  return { browserId, request };
}

export const workosConnect = new Hono()
  .get(connectPath, async (c) => {
    const pilot = getWorkosMcpPilot();
    if (!pilot) return c.notFound();
    c.header("Cache-Control", "no-store");

    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Sign in to continue" }, 401);

    const activeUser = await findActiveUser(session.user.id);
    if (!activeUser) {
      return c.json({ error: "Your DEX account is not active" }, 403);
    }
    if (!getPending(c)) {
      return c.json({ error: expired }, 400);
    }

    const collections = await listWorkosUserCollections(activeUser.id);
    if (!collections.some((collection) => collection.canGrant)) {
      return c.json(
        {
          error:
            "You need admin or owner access to at least one collection to connect",
        },
        403,
      );
    }

    return c.json({
      user: { email: activeUser.email },
      collections,
      scopes: McpScopes.map((scope) => ({
        ...scope,
        write: isMcpWriteScope(scope.id),
      })),
    });
  })
  .post(connectPath, async (c) => {
    const pilot = getWorkosMcpPilot();
    if (!pilot) return c.notFound();
    c.header("Cache-Control", "no-store");

    if (c.req.header("Origin") !== new URL(env.FRONTEND_URL).origin) {
      return c.json({ error: "Invalid connection origin" }, 403);
    }

    const body = bodySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: "Invalid connection request" }, 400);
    }

    if ("externalAuthId" in body.data) {
      for (const [key, request] of pending) {
        if (request.expiresAt <= Date.now()) pending.delete(key);
      }
      const current = getPending(c);
      if (current) pending.delete(current.browserId);
      if (pending.size >= 1024) {
        return c.json({ error: "Try connecting again in a few minutes" }, 429);
      }

      const id = randomBytes(32).toString("base64url");
      pending.set(id, {
        externalAuthId: body.data.externalAuthId,
        expiresAt: Date.now() + lifetimeSeconds * 1000,
      });
      setCookie(c, cookieName, id, {
        ...cookieOptions(),
        maxAge: lifetimeSeconds,
      });
      return c.body(null, 204);
    }

    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Sign in to continue" }, 401);

    const activeUser = await findActiveUser(session.user.id);
    if (!activeUser) {
      return c.json({ error: "Your DEX account is not active" }, 403);
    }

    const current = getPending(c);
    if (!current) return c.json({ error: expired }, 400);

    const collections = await listWorkosUserCollections(activeUser.id);
    const grant = validateWorkosGrantSelection(
      collections,
      body.data.collections,
    );
    if (!grant) {
      return c.json(
        { error: "Select collections and permissions you can grant" },
        400,
      );
    }

    // Claim the transaction once, after every check has passed.
    if (!pending.delete(current.browserId)) {
      return c.json({ error: expired }, 400);
    }
    deleteCookie(c, cookieName, cookieOptions());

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
            external_auth_id: current.request.externalAuthId,
            user: { id: activeUser.id, email: activeUser.email },
            user_consent_options: [buildWorkosGrantOption(grant)],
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
