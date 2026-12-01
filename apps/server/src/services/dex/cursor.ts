import { z } from "zod";
import { invalidInput } from "~/services/errors";

/*
 * Opaque keyset cursors for the agent and MCP tools: base64url JSON naming
 * what the cursor was issued for (a collection, or a search query), the sort
 * key of the last item returned, and that item's id as the tiebreak. A
 * cursor that doesn't decode, or was issued for something else, is
 * `INVALID_INPUT`, never a database error.
 */

const INVALID_CURSOR =
  "This cursor isn't valid for this request. Call again without a cursor to start from the first page.";

const TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;

const collectionCursor = z.object({
  collectionId: z.string(),
  /** Postgres `timestamp` text, kept to the microsecond. */
  sortKey: z.string().regex(TIMESTAMP),
  /** The last item returned; breaks ties on the sort key. */
  itemId: z.uuid(),
});

const searchCursor = z.object({
  query: z.string(),
  /** A `ts_rank` value (float4) as Postgres prints it. */
  sortKey: z.string().refine((v) => Number.isFinite(Number(v))),
  /** The last item returned; breaks ties on the sort key. */
  itemId: z.uuid(),
});

export type CollectionCursor = z.infer<typeof collectionCursor>;
export type SearchCursor = z.infer<typeof searchCursor>;

function encode(payload: object): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

function decode<T>(cursor: string, schema: z.ZodType<T>): T {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw invalidInput(INVALID_CURSOR);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw invalidInput(INVALID_CURSOR);
  return parsed.data;
}

export const encodeCollectionCursor = (cursor: CollectionCursor): string =>
  encode(cursor);

/** The cursor's position, if it was issued for `collectionId`. */
export function decodeCollectionCursor(
  cursor: string,
  collectionId: string,
): CollectionCursor {
  const decoded = decode(cursor, collectionCursor);
  if (decoded.collectionId !== collectionId) throw invalidInput(INVALID_CURSOR);
  return decoded;
}

export const encodeSearchCursor = (cursor: SearchCursor): string =>
  encode(cursor);

/** The cursor's position, if it was issued for `query`. */
export function decodeSearchCursor(
  cursor: string,
  query: string,
): SearchCursor {
  const decoded = decode(cursor, searchCursor);
  if (decoded.query !== query) throw invalidInput(INVALID_CURSOR);
  return decoded;
}
