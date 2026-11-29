import { z } from "zod";
import { itemService } from "~/services/item.service";
import { collectionScopeIds, type OperationActor } from "./actor";
import { ok } from "./result";

export const searchItemsTool = {
  name: "search_items",
  description:
    "Search through all your saved items using full-text search. Returns matching items with title, URL, and other metadata.",
  inputSchema: z.object({
    query: z.string().min(1).describe("Search query to find items"),
  }),
};

export type SearchItemsInput = z.infer<typeof searchItemsTool.inputSchema>;

/**
 * Full-text search over items the actor created. A user searches all of
 * them; an API key only those in the root collections in its scope.
 */
export async function searchItems(
  actor: OperationActor,
  { query }: SearchItemsInput,
) {
  const results = await itemService.searchItems(
    actor.userId,
    query,
    collectionScopeIds(actor),
  );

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
