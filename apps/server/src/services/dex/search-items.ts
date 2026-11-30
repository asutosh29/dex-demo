import { z } from "zod";
import { and, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { itemIsAccessible } from "./access";
import type { OperationActor } from "./actor";
import { checkQuery, MAX_QUERY_LENGTH } from "./input";
import { ok } from "./result";

export const searchItemsTool = {
  name: "search_items",
  description:
    "Search through all your saved items using full-text search. Returns matching items with title, URL, and other metadata.",
  inputSchema: z.object({
    query: z
      .string()
      .describe(
        `Search query to find items: non-blank, at most ${MAX_QUERY_LENGTH} characters`,
      ),
  }),
};

export type SearchItemsInput = z.infer<typeof searchItemsTool.inputSchema>;

/**
 * Full-text search over every item the actor can see, whoever added it:
 * items in roots they're a member of and those roots' sub-collections,
 * limited to an API key's scope. Best matches first.
 */
export async function searchItems(
  actor: OperationActor,
  input: SearchItemsInput,
) {
  const query = checkQuery("query", input.query);
  const tsQuery = sql`websearch_to_tsquery('english', ${query})`;
  const results = await db
    .select()
    .from(itemsTable)
    .where(
      and(
        sql`${itemsTable.searchVector} @@ ${tsQuery}`,
        itemIsAccessible(actor),
      ),
    )
    .orderBy(sql`ts_rank(${itemsTable.searchVector}, ${tsQuery}) DESC`);

  return ok({
    query,
    resultCount: results.length,
    items: results.map((item) => ({
      id: item.id,
      title: item.title,
      url: item.url,
      tldr: item.tldr,
    })),
  });
}
