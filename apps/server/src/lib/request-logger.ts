import type { MiddlewareHandler } from "hono";
import { requestId } from "hono/request-id";
import { routePath } from "hono/route";
import type { Logger } from "pino";

declare module "hono" {
  interface ContextVariableMap {
    /** Request-scoped logger carrying the request ID (and user ID once known). */
    logger: Logger;
  }
}

/**
 * Assigns a request ID (honouring an incoming `X-Request-Id`), attaches a
 * child logger to the context, and emits one `info` access line when the
 * response finishes. Never logs headers or bodies.
 */
export function requestLogging(baseLogger: Logger): MiddlewareHandler[] {
  const accessLog: MiddlewareHandler = async (c, next) => {
    const start = performance.now();
    c.set("logger", baseLogger.child({ requestId: c.get("requestId") }));

    try {
      await next();
    } finally {
      // Mastra's request context gets the user ID from the auth middleware.
      const requestContext = (c.var as Record<string, unknown>)
        .requestContext as { get(key: string): unknown } | undefined;
      const userId = requestContext?.get("userId");
      c.get("logger").info(
        {
          method: c.req.method,
          route: routePath(c, -1),
          status: c.res.status,
          durationMs: Math.round((performance.now() - start) * 100) / 100,
          ...(typeof userId === "string" ? { userId } : {}),
        },
        "request completed",
      );
    }
  };
  return [requestId(), accessLog];
}
