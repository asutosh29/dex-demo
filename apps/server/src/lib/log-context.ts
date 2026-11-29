import { AsyncLocalStorage } from "node:async_hooks";

/** Fields every log line written during a request carries. */
export interface LogContext {
  requestId: string;
  /** Set once auth resolves the caller. */
  userId?: string;
}

const storage = new AsyncLocalStorage<LogContext>();

/** Runs `fn` (and everything it awaits) inside a request's log context. */
export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  return storage.run(context, fn);
}

/** Records the authenticated user on the current request's log context. */
export function setLogUserId(userId: string | undefined): void {
  const context = storage.getStore();
  if (context && userId) context.userId = userId;
}

/** Pino `mixin`: the current request's log fields, or none outside a request. */
export function logContextFields(): Partial<LogContext> {
  const context = storage.getStore();
  if (!context) return {};
  return context.userId
    ? { requestId: context.requestId, userId: context.userId }
    : { requestId: context.requestId };
}
