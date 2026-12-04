import { z } from "zod";
import { and, desc, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { itemIsAccessible } from "./access";
import type { ReadOperationActor } from "./actor";
import { decodeSearchCursor, encodeSearchCursor } from "./cursor";
import { checkBounds, checkQuery, MAX_QUERY_LENGTH } from "./input";
import { placedItemViews, type PlacedItemView } from "./item-view";
import { ok, pageNote, type OperationResult } from "./result";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

export const searchItemsTool = {
  name: "search_items",
  description:
    "Search through all items you can access using full-text search, best matches first. Returns one page of matching items, each with `placements` listing the collections it sits in.",
  inputSchema: z.object({
    query: z
      .string()
      .describe(
        `Search query to find items: non-blank, at most ${MAX_QUERY_LENGTH} characters`,
      ),
    limit: z
      .number()
      .nullish()
      .describe(
        `Number of items to fetch: a whole number from 1 to ${MAX_LIMIT}. Pass null (or omit it) for the default of ${DEFAULT_LIMIT}.`,
      ),
    cursor: z
      .string()
      .nullish()
      .describe(
        "Pagination cursor from a previous call's pagination.nextCursor for the same query. Pass null (or omit it) on the first call.",
      ),
  }),
};

export type SearchItemsInput = z.infer<typeof searchItemsTool.inputSchema>;

/**
 * Full-text search over every item the actor can see, whoever added it:
 * items in roots they're a member of and those roots' sub-collections,
 * limited to an API key's scope. Best matches first, item id as tiebreak.
 */
export async function searchItems(
  actor: ReadOperationActor,
  input: SearchItemsInput,
  rootFilter?: string[],
): Promise<
  OperationResult<{
    query: string;
    resultCount: number;
    message?: string;
    items: PlacedItemView[];
    pagination: { hasMore: boolean; nextCursor: string | null };
  }>
> {
  const query = checkQuery("query", input.query);
  const limit =
    checkBounds("limit", input.limit, 1, MAX_LIMIT) ?? DEFAULT_LIMIT;
  const after = input.cursor
    ? decodeSearchCursor(input.cursor, query)
    : undefined;

  const tsQuery = sql`websearch_to_tsquery('english', ${query})`;
  const rank = sql`ts_rank(${itemsTable.searchVector}, ${tsQuery})`;
  const rows = await db
    .select({
      id: itemsTable.id,
      title: itemsTable.title,
      url: itemsTable.url,
      tldr: itemsTable.tldr,
      tags: itemsTable.tags,
      // As text so the cursor round-trips the float4 rank exactly.
      sortKey: sql<string>`${rank}::text`,
    })
    .from(itemsTable)
    .where(
      and(
        sql`${itemsTable.searchVector} @@ ${tsQuery}`,
        itemIsAccessible(actor, rootFilter),
        after
          ? sql`(${rank}, ${itemsTable.id}) < (${after.sortKey}::real, ${after.itemId})`
          : undefined,
      ),
    )
    .orderBy(desc(rank), desc(itemsTable.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    hasMore && last
      ? encodeSearchCursor({ query, sortKey: last.sortKey, itemId: last.id })
      : null;

  return ok({
    query,
    resultCount: page.length,
    ...pageNote(page.length, hasMore),
    items: await placedItemViews(actor, page, rootFilter),
    pagination: { hasMore, nextCursor },
  });
}
