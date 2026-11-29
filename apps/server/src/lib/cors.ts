import type { MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { MASTRA_API_PREFIX } from "~/constants/routes";
import { trustedOrigins } from "./constants";
import { env } from "./env";

/** Frontend and extension: credentialed, for every route except `/mastra`. */
const credentialedCors = cors({
  origin: trustedOrigins,
  allowHeaders: [
    "Content-Type",
    "Authorization",
    "X-API-Key",
    "x-mastra-client-type",
  ],
  credentials: true,
});

/**
 * Mastra Studio: only Mastra's built-in API. Studio always fetches with
 * `credentials: "include"`, so the browser needs credentialed CORS here.
 * Cookies grant nothing on these routes: Mastra auth accepts only the admin
 * bearer token, and Studio is never a Better Auth trusted origin. Studio adds
 * the dev-playground header when talking to a local server; that header is
 * only allowed outside production.
 */
const studioCors = cors({
  origin: env.MASTRA_STUDIO_URL ? [env.MASTRA_STUDIO_URL] : [],
  allowHeaders: [
    "Content-Type",
    "Authorization",
    "x-mastra-client-type",
    ...(env.NODE_ENV === "production" ? [] : ["x-mastra-dev-playground"]),
  ],
  credentials: true,
});

const isMastraPath = (path: string) =>
  path === MASTRA_API_PREFIX || path.startsWith(`${MASTRA_API_PREFIX}/`);

export const appCors: MiddlewareHandler = (c, next) =>
  isMastraPath(c.req.path) ? studioCors(c, next) : credentialedCors(c, next);
