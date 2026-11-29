import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino";
import pretty from "pino-pretty";
import { PinoLogger } from "@mastra/loggers";
import { env } from "~/lib/env";
import { logContextFields } from "~/lib/log-context";

/**
 * Server logging.
 *
 * Level policy for contributors:
 * - `error`: unexpected failures only, logged once (where they are handled).
 * - `warn`:  auth failures, rate limits, upstream provider failures.
 * - `info`:  the per-request access line and a small set of domain events,
 *            never with secret values.
 * - `debug`: agent / MCP tool invocations and other diagnostic detail.
 *
 * Every line written while handling a request (by these loggers, Mastra's
 * included) carries the request ID, and the user ID once auth resolves it.
 * Inside a route, use `c.get("logger")`. Never log request or response bodies.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";
export type Environment = "development" | "test" | "production";

const SERVICE_NAME = "dex-server";
const REDACTED = "[Redacted]";

/** Field names whose values are censored at any depth (case-insensitive). */
export const REDACTED_KEYS: readonly string[] = [
  "cookie",
  "set-cookie",
  "authorization",
  "x-api-key",
  "apikey",
  "key",
  "encryptedkey",
  "token",
  "secret",
  "password",
];
const redactedKeySet = new Set(REDACTED_KEYS);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactDeep(value: unknown, seen: WeakSet<object>): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) return value;
    seen.add(value);
    return value.map((v) => redactDeep(v, seen));
  }
  if (!isPlainObject(value)) return value;
  if (seen.has(value)) return value;
  seen.add(value);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = redactedKeySet.has(k.toLowerCase())
      ? REDACTED
      : redactDeep(v, seen);
  }
  return out;
}

/** Pino options shared by the app logger and Mastra's logger. */
function sharedOptions(level: LogLevel, environment: Environment) {
  return {
    level,
    mixin: logContextFields,
    formatters: {
      // Replace pid/hostname with the service base fields.
      bindings: (bindings: pino.Bindings) => ({
        service: SERVICE_NAME,
        env: environment,
        ...(bindings.name ? { logger: bindings.name } : {}),
      }),
      log: (object: Record<string, unknown>) =>
        redactDeep(object, new WeakSet()) as Record<string, unknown>,
    },
  } satisfies LoggerOptions;
}

/** Human-readable stream for development. Matches Mastra's pretty format. */
function prettyStream() {
  return pretty({
    colorize: true,
    levelFirst: true,
    ignore: "pid,hostname,component",
    colorizeObjects: true,
    translateTime: "SYS:standard",
    singleLine: false,
  });
}

export interface CreateLoggerOptions {
  level: LogLevel;
  environment: Environment;
  /** Override the output stream (tests). Output is JSON when given. */
  destination?: DestinationStream;
}

/** App logger: pretty in development, JSON lines otherwise. */
export function createLogger({
  level,
  environment,
  destination,
}: CreateLoggerOptions): Logger {
  const stream =
    destination ?? (environment === "development" ? prettyStream() : undefined);
  return pino(sharedOptions(level, environment), stream);
}

/** Mastra logger with the same format, level and redaction as the app logger. */
export function createMastraLogger({
  level,
  environment,
}: Omit<CreateLoggerOptions, "destination">): PinoLogger {
  const { formatters, mixin } = sharedOptions(level, environment);
  return new PinoLogger({
    name: "mastra",
    level,
    formatters,
    mixin,
    prettyPrint: environment === "development",
  });
}

/** The server's root logger. Prefer `c.get("logger")` inside requests. */
export const logger = createLogger({
  level: env.LOG_LEVEL,
  environment: env.NODE_ENV,
});
