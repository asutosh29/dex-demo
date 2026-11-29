import type { MiddlewareHandler } from "hono";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import type { Logger } from "pino";
import { runWithLogContext } from "~/lib/log-context";

declare module "hono" {
  interface ContextVariableMap {
    /** Logger for this request; its lines carry the request ID (and user ID once known). */
    logger: Logger;
  }
}

/**
 * Assigns a request ID (honouring an incoming `X-Request-Id`), runs the rest
 * of the request inside a log context so every line written meanwhile
 * carries that ID (and the user ID once auth records it), and emits one
 * `info` access line when the response finishes. Never logs headers or
 * bodies.
 */
export function requestLogging(baseLogger: Logger): MiddlewareHandler[] {
  const accessLog: MiddlewareHandler = (c, next) =>
    runWithLogContext({ requestId: c.get("requestId") }, async () => {
      const start = performance.now();
      c.set("logger", baseLogger);

      try {
        await next();
      } finally {
        baseLogger.info(
          {
            method: c.req.method,
            route: routePath(c, -1),
            status: c.res.status,
            durationMs: Math.round((performance.now() - start) * 100) / 100,
          },
          "request completed",
        );
      }
    });
  return [requestId(), accessLog];
}
