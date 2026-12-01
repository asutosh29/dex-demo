import { z } from "zod";
import { logBoundaryError } from "~/lib/error-reporting";
import { logger } from "~/lib/logger";
import {
  errorBody,
  INTERNAL_SERVER_ERROR,
  isDomainError,
  type DomainError,
  type ErrorBodyCode,
} from "~/services/errors";
import { noAccessibleCollection } from "./errors";

/**
 * What every agent and MCP tool returns when it refuses or fails: a code the
 * caller can branch on and a message that tells the model what to do next.
 * It is the shared error body without `details`; tools with an
 * `outputSchema` (the web tools) list it as one of their outputs.
 */
export const toolErrorSchema = z.object({
  error: z.object({
    code: z.custom<ErrorBodyCode>((code) => typeof code === "string"),
    message: z.string(),
  }),
});

export type ToolError = z.infer<typeof toolErrorSchema>;

/** A domain error as a tool's refusal: its code and safe message. */
export function toToolError({ code, message }: DomainError): ToolError {
  return errorBody(code, message);
}

/**
 * Outcome of a Dex tool call. Operations return `ok(data)` and throw a
 * `DomainError` to refuse; {@link runTool} turns any throw into `error`.
 */
export type OperationResult<T> =
  { ok: true; data: T } | { ok: false; error: ToolError };

export const ok = <T>(data: T): OperationResult<T> => ({ ok: true, data });

/** What a paginated tool says when a page holds no items. */
export const NO_MORE_ITEMS = "No more items";

/** What a paginated tool says on its last page of items. */
export const NO_MORE_AFTER_PAGE = "No more items after this page.";

/**
 * Tells the model where paging ends, so it stops asking for more. An empty
 * page (an empty collection, no matches, or a cursor past the end) says
 * "No more items"; the last non-empty page says there are none after it;
 * any other page says nothing. Not an error.
 */
export const pageNote = (
  pageLength: number,
  hasMore: boolean,
): { message?: typeof NO_MORE_ITEMS | typeof NO_MORE_AFTER_PAGE } => {
  if (pageLength === 0) return { message: NO_MORE_ITEMS };
  return hasMore ? {} : { message: NO_MORE_AFTER_PAGE };
};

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
    return toToolError(noAccessibleCollection(error.details.collectionId));
  }
  if (isDomainError(error)) return toToolError(error);
  return errorBody(
    INTERNAL_SERVER_ERROR,
    `Something went wrong on our side while running ${tool}. Try once more; if it fails again, tell the user.`,
  );
}

/** The tool payload for a result: its data, or the error object. */
export const payloadOf = <R extends OperationResult<unknown>>(
  result: R,
): Extract<R, { ok: true }>["data"] | ToolError =>
  (result.ok ? result.data : result.error) as
    Extract<R, { ok: true }>["data"] | ToolError;
