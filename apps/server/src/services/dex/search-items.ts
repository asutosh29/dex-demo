import { z } from "zod";
import { and, desc, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { itemIsAccessible } from "./access";
import type { OperationActor } from "./actor";
import { decodeSearchCursor, encodeSearchCursor } from "./cursor";
import { placedItemViews } from "./item-view";
import { ok } from "./result";

export const searchItemsTool = {
  name: "search_items",
  description:
    "Search through all items you can access using full-text search, best matches first. Returns one page of matching items, each with `placements` listing the collections it sits in.",
  inputSchema: z.object({
    query: z.string().min(1).describe("Search query to find items"),
    limit: z
      .number()
      .min(1)
      .max(50)
      .optional()
      .describe("Number of items to fetch. Min: 1, Max: 50. Default: 25."),
    cursor: z
      .string()
      .optional()
      .describe(
        "Pagination cursor from a previous call's pagination.nextCursor for the same query. Do not provide on the first call.",
      ),
  }),
};

export type SearchItemsInput = z.infer<typeof searchItemsTool.inputSchema>;

const DEFAULT_LIMIT = 25;

/**
 * Full-text search over every item the actor can see, whoever added it:
 * items in roots they're a member of and those roots' sub-collections,
 * limited to an API key's scope. Best matches first, item id as tiebreak.
 */
export async function searchItems(
  actor: OperationActor,
  { query, limit = DEFAULT_LIMIT, cursor }: SearchItemsInput,
) {
  const after = cursor ? decodeSearchCursor(cursor, query) : undefined;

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
        itemIsAccessible(actor),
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
    items: await placedItemViews(actor, page),
    pagination: { hasMore, nextCursor },
  });
}
