import type { MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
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
 * Mastra Studio: only Mastra's built-in API, authenticated by bearer token,
 * so no cookies. Studio adds the dev-playground header when talking to a
 * local server; that header is only allowed outside production.
 */
const studioCors = cors({
  origin: env.MASTRA_STUDIO_URL ? [env.MASTRA_STUDIO_URL] : [],
  allowHeaders: [
    "Content-Type",
    "Authorization",
    "x-mastra-client-type",
    ...(env.NODE_ENV === "production" ? [] : ["x-mastra-dev-playground"]),
  ],
  credentials: false,
});

const isMastraPath = (path: string) =>
  path === "/mastra" || path.startsWith("/mastra/");

export const appCors: MiddlewareHandler = (c, next) =>
  isMastraPath(c.req.path) ? studioCors(c, next) : credentialedCors(c, next);
