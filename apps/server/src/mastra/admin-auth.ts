import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { MASTRA_API_PREFIX } from "~/constants/routes";

export const MASTRA_ADMIN = { id: "mastra-admin", role: "admin" } as const;
type MastraAdmin = typeof MASTRA_ADMIN;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

/** Constant-time comparison of a presented token with the admin password. */
function matches(token: string, password: string) {
  // Hashing gives both sides the same length, as timingSafeEqual requires.
  return timingSafeEqual(digest(token), digest(password));
}

/**
 * Mastra `server.auth` config: every built-in route under `/mastra` requires
 * the admin password as a bearer token. Routes outside `/mastra` (such as
 * `/chat`, which does its own session auth) are not covered. With no
 * password configured, no token is accepted.
 */
export function createMastraAdminAuth(password: string | undefined) {
  return {
    protected: [MASTRA_API_PREFIX, `${MASTRA_API_PREFIX}/*`],
    authenticateToken: async (token: string): Promise<MastraAdmin | null> =>
      password && token && matches(token, password) ? MASTRA_ADMIN : null,
    authorize: async (_path: string, _method: string, user: unknown) =>
      user === MASTRA_ADMIN,
  };
}

/**
 * Refuses `/mastra` requests that carry an `apiKey` query parameter. Mastra
 * would read the admin token from it; the token is accepted only in the
 * `Authorization` header, so it never appears in URLs or access logs.
 */
export const rejectQueryToken: MiddlewareHandler = async (c, next) => {
  if (c.req.query("apiKey") !== undefined) {
    return c.json({ error: "Send the token in the Authorization header" }, 401);
  }
  await next();
};
