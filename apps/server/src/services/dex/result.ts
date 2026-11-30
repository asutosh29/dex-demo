import { logBoundaryError } from "~/lib/error-reporting";
import { logger } from "~/lib/logger";
import { isDomainError } from "~/services/errors";
import { noAccessibleCollection } from "./errors";

/**
 * What every agent and MCP tool returns when it refuses or fails: a code the
 * caller can branch on and a message that tells the model what to do next.
 */
export type ToolError = { error: { code: string; message: string } };

/**
 * Outcome of a Dex tool call. Operations return `ok(data)` and throw a
 * `DomainError` to refuse; {@link runTool} turns any throw into `error`.
 */
export type OperationResult<T> =
  { ok: true; data: T } | { ok: false; error: ToolError };

export const ok = <T>(data: T): OperationResult<T> => ({ ok: true, data });

/** What a paginated tool says when a page holds no items. */
export const NO_MORE_ITEMS = "No more items";

/**
 * `{ message: "No more items" }` for an empty page (an empty collection, no
 * matches, or a cursor past the end), else nothing. Not an error.
 */
export const emptyPageNote = (
  pageLength: number,
): { message?: typeof NO_MORE_ITEMS } =>
  pageLength === 0 ? { message: NO_MORE_ITEMS } : {};

/**
 * The one wrapper around every Dex tool call, for both surfaces. A domain
 * error becomes `{ error: { code, message } }` with its safe message; a
 * missing or inaccessible collection always reads the same; anything else
 * is a generic error with no internals, logged once at `error`.
 */
export async function runTool<R extends OperationResult<unknown>>(
  tool: string,
  operation: () => Promise<R>,
): Promise<R | { ok: false; error: ToolError }> {
  try {
    return await operation();
  } catch (error) {
    logBoundaryError(logger, error, { tool });
    return { ok: false, error: toolError(tool, error) };
  }
}

function toolError(tool: string, error: unknown): ToolError {
  if (isDomainError(error, "COLLECTION_NOT_FOUND")) {
    const { code, message } = noAccessibleCollection(
      error.details.collectionId,
    );
    return { error: { code, message } };
  }
  if (isDomainError(error)) {
    return { error: { code: error.code, message: error.message } };
  }
  return {
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: `Something went wrong on our side while running ${tool}. Try once more; if it fails again, tell the user.`,
    },
  };
}

/** The tool payload for a result: its data, or the error object. */
export const payloadOf = <R extends OperationResult<unknown>>(result: R) =>
  (result.ok ? result.data : result.error) as
    Extract<R, { ok: true }>["data"] | ToolError;
