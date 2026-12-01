import { Writable } from "node:stream";
import { createLogger } from "~/lib/logger";

export type LogLine = Record<string, unknown> & { level: number; msg?: string };

/** Pino level numbers. */
export const LEVEL = { debug: 20, info: 30, warn: 40, error: 50 } as const;

/** A debug-level JSON logger whose lines are captured for assertions. */
export function captureLogger() {
  const lines: LogLine[] = [];
  const raw: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      for (const line of chunk.toString().split("\n").filter(Boolean)) {
        raw.push(line);
        lines.push(JSON.parse(line));
      }
      cb();
    },
  });
  const logger = createLogger({
    level: "debug",
    environment: "test",
    destination,
  });
  return { logger, lines, raw };
}
