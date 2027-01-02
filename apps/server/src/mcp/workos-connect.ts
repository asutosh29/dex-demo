import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { auth } from "~/lib/auth";
import { env } from "~/lib/env";
import { logger } from "~/lib/logger";
import { findActiveUser, getWorkosMcpConfig } from "~/lib/workos-mcp";
import { isMcpWriteScope, McpScope, McpScopes } from "./scopes";
import {
  buildWorkosGrantOption,
  listWorkosUserCollections,
  validateWorkosGrantSelection,
} from "./workos-consent";
import {
  claimConnectHandoff,
  countConnectHandoffs,
  createStoredGrant,
  finishConnectHandoff,
  getConnectHandoff,
  pruneConnectHandoffs,
  releaseConnectHandoff,
  upsertConnectHandoff,
} from "./workos-grant-store";

const connectPath = "/api/mcp/connect";
const cookieName = "dex_mcp_connect";
const lifetimeSeconds = 300;
const maxHandoffs = 1024;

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
    .min(1),
  allowRootCreate: z.boolean().optional(),
});
const bodySchema = z.union([startSchema, completeSchema]);
const completionSchema = z.object({ redirect_uri: z.url() });
const expired = "The connection request expired";

function cookieOptions() {
  const frontendOrigin = new URL(env.FRONTEND_URL).origin;
  const backendOrigin = new URL(env.BACKEND_URL).origin;
  const crossSite = frontendOrigin !== backendOrigin;
  const secure = crossSite || new URL(env.BACKEND_URL).protocol === "https:";
  return {
    path: connectPath,
    httpOnly: true,
    sameSite: (crossSite ? "None" : "Lax") as "None" | "Lax",
    secure,
  };
}

async function readPending(c: Context) {
  const browserId = getCookie(c, cookieName);
  if (!browserId) return undefined;
  const request = await getConnectHandoff(browserId);
  if (!request) return undefined;
  return { browserId, request };
}

function isAuthKitCallback(destination: URL, issuerOrigin: string): boolean {
  if (destination.origin !== issuerOrigin) return false;
  const path = destination.pathname.replace(/\/$/, "") || "/";
  if (path === "/oauth2/external/callback") return true;
  if (path === "/oauth/authorize/complete") {
    return Boolean(destination.searchParams.get("state"));
  }
  return /^\/oauth2?\//.test(path);
}

export const workosConnect = new Hono()
  .get(connectPath, async (c) => {
    const workosMcp = getWorkosMcpConfig();
    if (!workosMcp) return c.notFound();
    c.header("Cache-Control", "no-store");

    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Sign in to continue" }, 401);

    const activeUser = await findActiveUser(session.user.id);
    if (!activeUser) {
      return c.json({ error: "Your DEX account is not active" }, 403);
    }
    if (!(await readPending(c))) {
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
    const workosMcp = getWorkosMcpConfig();
    if (!workosMcp) return c.notFound();
    c.header("Cache-Control", "no-store");

    if (c.req.header("Origin") !== new URL(env.FRONTEND_URL).origin) {
      return c.json({ error: "Invalid connection origin" }, 403);
    }

    const body = bodySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: "Invalid connection request" }, 400);
    }

    if ("externalAuthId" in body.data) {
      const current = await readPending(c);
      if (current) await finishConnectHandoff(current.browserId);

      if ((await countConnectHandoffs()) >= maxHandoffs) {
        await pruneConnectHandoffs(maxHandoffs - 1);
      }

      const id = randomBytes(32).toString("base64url");
      await upsertConnectHandoff({
        id,
        externalAuthId: body.data.externalAuthId,
        expiresAt: new Date(Date.now() + lifetimeSeconds * 1000),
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

    const current = await readPending(c);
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

    const handoff = await claimConnectHandoff(current.browserId);
    if (!handoff) {
      return c.json({ error: expired }, 400);
    }

    // Root creation also needs at least one granted `collections:write`
    // scope, otherwise the create_collection tool is never registered.
    const allowRootCreate =
      (body.data.allowRootCreate ?? false) &&
      grant.collections.some((row) =>
        row.scopes.includes(McpScope.COLLECTIONS_WRITE),
      );

    let grantId: string;
    try {
      grantId = await createStoredGrant({
        userId: activeUser.id,
        issuer: workosMcp.issuer,
        grant,
        allowRootCreate,
      });
    } catch (error) {
      await releaseConnectHandoff(current.browserId);
      logger.warn({ err: error }, "Failed to persist MCP OAuth grant");
      return c.json({ error: "Could not save your connection settings" }, 500);
    }

    try {
      const response = await fetch(
        "https://api.workos.com/authkit/oauth2/complete",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workosMcp.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            external_auth_id: handoff.externalAuthId,
            user: { id: activeUser.id, email: activeUser.email },
            user_consent_options: [
              buildWorkosGrantOption({
                grantId,
                grant,
                allowRootCreate,
              }),
            ],
          }),
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        },
      );
      if (response.ok) {
        const { redirect_uri } = completionSchema.parse(await response.json());
        const destination = new URL(redirect_uri);
        if (
          !destination.username &&
          !destination.password &&
          isAuthKitCallback(destination, new URL(workosMcp.issuer).origin)
        ) {
          await finishConnectHandoff(current.browserId);
          deleteCookie(c, cookieName, cookieOptions());
          return c.json({ redirectUri: destination.href });
        }
        logger.warn(
          { status: response.status, pathname: destination.pathname },
          "WorkOS completion returned an unexpected redirect_uri",
        );
      } else {
        logger.warn(
          { status: response.status },
          "WorkOS OAuth completion request failed",
        );
      }
    } catch (error) {
      logger.warn({ err: error }, "WorkOS OAuth completion request errored");
    }

    await releaseConnectHandoff(current.browserId);
    return c.json({ error: "WorkOS could not complete the connection" }, 502);
  });
