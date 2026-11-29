import { createHash, timingSafeEqual } from "node:crypto";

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
    protected: ["/mastra", "/mastra/*"],
    authenticateToken: async (token: string): Promise<MastraAdmin | null> =>
      password && token && matches(token, password) ? MASTRA_ADMIN : null,
    authorize: async (_path: string, _method: string, user: unknown) =>
      user === MASTRA_ADMIN,
  };
}
