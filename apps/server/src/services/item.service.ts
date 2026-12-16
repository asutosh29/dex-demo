import { db, type DbTransaction } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  userCollectionsTable,
} from "~/db/schema";
import { eq, and, or, inArray, sql, desc, getTableColumns } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { extractOpenGraphData, getOembedData } from "./utils/ogp";
import { parseHtmlContent } from "./utils/html-parser";
import {
  WebpageTaggerAgent,
  WebpageTaggerAgentWithTitle,
  WebpageVisionTaggerAgent,
  WebpageVisionTaggerAgentWithTitle,
} from "./agent/tag";
import { AgentResponse } from "~/lib/types";
import z from "zod";
import { getActor, assertCan, Action } from "./rbac";
import { resolveCollection } from "./collection/resolve";
import {
  canAccessCollection,
  collectionIsAccessible,
  itemIsAccessible,
} from "./dex/access";
import { userActor } from "./dex/actor";
import { logger } from "~/lib/logger";
import { embeddingService } from "./search/embedding.service";
import { vectorIndexService } from "./search/vector-index.service";

type Item = typeof itemsTable.$inferSelect;

/** What enrichment works out for a URL: everything an item stores but it. */
export type ItemContent = Pick<
  Item,
  "title" | "image" | "favicon" | "tldr" | "tags"
> & {
  pageContent?: string | null;
};

/** A collection to place a new item in, with its root (touched on insert). */
export type ItemPlacement = { collectionId: string; rootId: string };

export class ItemService {
  /**
   * Create a new item
   */
  async createItem(
    userId: string,
    data: {
      url: string;
      collectionId?: string;
    },
  ): Promise<Item> {
    // Normalize URL: ensure it starts with https:// or http://
    let normalizedUrl = data.url.trim();
    if (
      !normalizedUrl.startsWith("http://") &&
      !normalizedUrl.startsWith("https://")
    ) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    // Access check must precede side effects (OGP fetch, agent calls).
    if (data.collectionId) {
      const actor = await getActor(userId, data.collectionId);
      assertCan(actor, Action.ITEM_ADD);
    }

    const placement = data.collectionId
      ? {
          collectionId: data.collectionId,
          rootId: (await resolveCollection(data.collectionId)).rootId,
        }
      : undefined;

    const content = await this.enrichUrl(normalizedUrl, {
      rootCollectionId: placement?.rootId,
    });

    const item = await db.transaction((tx) =>
      this.insertItem(tx, userId, normalizedUrl, content, placement),
    );

    // Non-blocking vector indexing so item creation stays snappy
    void vectorIndexService.indexItem(item.id);

    return item;
  }

  /**
   * Returns the most frequently used tags across a root collection and its
   * direct sub-collections, used to steer the tagger toward reusing existing
   * vocabulary instead of inventing near-duplicates.
   */
  async getTopCollectionTags(
    rootCollectionId: string,
    limit = 30,
  ): Promise<string[]> {
    const result = await db.execute<{ tag: string }>(sql`
      SELECT tag
      FROM (
        SELECT lower(trim(unnest(${itemsTable.tags}))) AS tag
        FROM ${itemsTable}
        INNER JOIN ${collectionItemsTable}
          ON ${collectionItemsTable.itemId} = ${itemsTable.id}
        INNER JOIN ${collectionsTable}
          ON ${collectionsTable.id} = ${collectionItemsTable.collectionId}
        WHERE ${collectionsTable.id} = ${rootCollectionId}
           OR ${collectionsTable.parentId} = ${rootCollectionId}
      ) t
      WHERE tag <> ''
      GROUP BY tag
      ORDER BY count(*) DESC, tag ASC
      LIMIT ${limit}
    `);

    return result.map((r) => r.tag);
  }

  /**
   * Fetches the page at `url` and has the tagger work out its title,
   * summary and tags. Reads only; nothing is written.
   */
  async enrichUrl(
    url: string,
    options?: { rootCollectionId?: string },
  ): Promise<ItemContent> {
    const [ogp, oembed, existingTags] = await Promise.all([
      extractOpenGraphData(url),
      getOembedData(url),
      options?.rootCollectionId
        ? this.getTopCollectionTags(options.rootCollectionId)
        : Promise.resolve([]),
    ]);

    const parsedData = await parseHtmlContent(url, oembed, ogp.description);
    const trimmedText = parsedData.content.trim();
    const taggerInput =
      existingTags.length > 0
        ? `Existing tags in this collection (prefer reusing these when relevant; only invent a new tag if none fit):\n${existingTags.join(", ")}\n\nWebpage content:\n${trimmedText || `URL: ${url}`}`
        : trimmedText || `URL: ${url}`;

    const needsTitle = !oembed?.title && !ogp.title;
    const previewImageUrl = (oembed?.thumbnail_url || ogp.image) as
      string | undefined;
    const isUsableVisionImage =
      typeof previewImageUrl === "string" &&
      /^https?:\/\//i.test(previewImageUrl) &&
      !/\.svg(?:$|\?)/i.test(previewImageUrl);
    const shouldUseVision = trimmedText.length < 120 && isUsableVisionImage;

    const schemaWithTitle = z.object({
      title: z.string(),
      tldr: z.string(),
      tags: z.array(z.string()),
    });
    const schemaWithoutTitle = z.object({
      tldr: z.string(),
      tags: z.array(z.string()),
    });

    let result;
    if (shouldUseVision) {
      logger.info(
        {
          url,
          contentLength: trimmedText.length,
          previewImageUrl,
        },
        "Thin text content detected; using vision tagger fallback",
      );
      try {
        const visionMessage = [
          {
            role: "user" as const,
            content: [
              { type: "text" as const, text: taggerInput },
              { type: "image" as const, image: previewImageUrl },
            ],
          },
        ];
        result = needsTitle
          ? await WebpageVisionTaggerAgentWithTitle.generate(visionMessage, {
              structuredOutput: { schema: schemaWithTitle },
            })
          : await WebpageVisionTaggerAgent.generate(visionMessage, {
              structuredOutput: { schema: schemaWithoutTitle },
            });
      } catch (error) {
        logger.warn(
          { err: error, url, previewImageUrl },
          "Vision tagger failed; falling back to text tagger",
        );
      }
    }

    if (!result) {
      result = needsTitle
        ? await WebpageTaggerAgentWithTitle.generate(taggerInput, {
            structuredOutput: { schema: schemaWithTitle },
          })
        : await WebpageTaggerAgent.generate(taggerInput, {
            structuredOutput: { schema: schemaWithoutTitle },
          });
    }

    let agentData;
    try {
      agentData = result.object;
    } catch (error) {
      logger.warn({ err: error }, "failed to parse agent data JSON");
    }

    const { title: agentTitle, tldr, tags } = agentData as AgentResponse;
    const normalizedTags = Array.from(
      new Set(
        (tags ?? [])
          .map((t) => t.trim().toLowerCase())
          .filter((t) => t.length > 0),
      ),
    ).slice(0, 4);

    const trimmedPageContent = parsedData.content?.trim()
      ? parsedData.content.trim().slice(0, 15000)
      : null;

    return {
      title: (oembed?.title || ogp.title || agentTitle)!,
      image: ((oembed?.thumbnail_url || ogp.image) as string) || null,
      favicon: ogp.favicon ?? null,
      tldr,
      pageContent: trimmedPageContent,
      tags: normalizedTags,
    };
  }

  /**
   * Inserts an item for `url` within `tx` and, with `placement`, adds it to
   * that collection and touches the root's updatedAt so top-level sorting
   * reflects activity in children. No permission checks: callers do those.
   */
  async insertItem(
    tx: DbTransaction,
    userId: string,
    url: string,
    content: ItemContent,
    placement?: ItemPlacement,
  ): Promise<Item> {
    const [item] = await tx
      .insert(itemsTable)
      .values({ ...content, url, creatorId: userId })
      .returning();

    if (placement) {
      await tx.insert(collectionItemsTable).values({
        collectionId: placement.collectionId,
        itemId: item.id,
      });
      await tx
        .update(collectionsTable)
        .set({ updatedAt: new Date() })
        .where(eq(collectionsTable.id, placement.rootId));
    }

    return item;
  }

  /**
   * Search items across title, tags, tldr, url, page_content, and collection/subcollection names.
   * Combines prefix-enabled PostgreSQL FTS with substring ILIKE matching so search-as-you-type
   * works reliably, and optionally scopes results to a collection (including its subcollections).
   */
  async searchItems(
    userId: string,
    query: string,
    options?: { collectionId?: string; limit?: number },
  ) {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const actor = userActor(userId);
    if (
      options?.collectionId &&
      !(await canAccessCollection(actor, options.collectionId))
    ) {
      return [];
    }

    const searchItemColumns = {
      id: itemsTable.id,
      type: itemsTable.type,
      url: itemsTable.url,
      title: itemsTable.title,
      tldr: itemsTable.tldr,
      tags: itemsTable.tags,
      favicon: itemsTable.favicon,
      image: itemsTable.image,
      creatorId: itemsTable.creatorId,
      createdAt: itemsTable.createdAt,
      updatedAt: itemsTable.updatedAt,
    };

    const limit = options?.limit ?? 30;
    const escapedLike = trimmed.replace(/[%_\\]/g, "\\$&");
    const likePattern = `%${escapedLike}%`;
    // Word-start regex prevents short queries like "red" from matching "powered"/"shared"
    const escapedRegex = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wordStartRegex = `\\m${escapedRegex}`;

    // Build a prefix-enabled tsquery (e.g. "webg hol" -> "'webg':* & 'hol':*")
    const tokens = trimmed
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter((t) => t.length > 0)
      .slice(0, 8);
    const prefixTsQuery =
      tokens.length > 0 ? tokens.map((t) => `'${t}':*`).join(" & ") : null;

    const visibleToUser = or(
      eq(itemsTable.creatorId, userId),
      itemIsAccessible(actor),
    );
    const accessibleCollectionJoin = and(
      eq(collectionItemsTable.collectionId, collectionsTable.id),
      collectionIsAccessible(actor),
    );

    const parentCollection = alias(collectionsTable, "parent_collection");

    const ftsMatch = prefixTsQuery
      ? sql`(
          ${itemsTable.searchVector} @@ to_tsquery('english', ${prefixTsQuery})
          OR ${itemsTable.searchVector} @@ websearch_to_tsquery('english', ${trimmed})
        )`
      : sql`${itemsTable.searchVector} @@ websearch_to_tsquery('english', ${trimmed})`;

    const substringMatch = sql`(
      ${itemsTable.title} ~* ${wordStartRegex}
      OR ${itemsTable.url} ILIKE ${likePattern} ESCAPE '\\'
      OR ${itemsTable.tldr} ~* ${wordStartRegex}
      OR array_to_string(${itemsTable.tags}, ' ') ~* ${wordStartRegex}
      OR coalesce(${itemsTable.pageContent}, '') ~* ${wordStartRegex}
      OR coalesce(${collectionsTable.title}, '') ~* ${wordStartRegex}
      OR coalesce(${parentCollection.title}, '') ~* ${wordStartRegex}
    )`;

    const rankExpr = prefixTsQuery
      ? sql<number>`(
          coalesce(ts_rank_cd(${itemsTable.searchVector}, to_tsquery('english', ${prefixTsQuery})), 0) * 3.0
          + coalesce(ts_rank_cd(${itemsTable.searchVector}, websearch_to_tsquery('english', ${trimmed})), 0) * 2.0
          + CASE WHEN ${itemsTable.title} ~* ${wordStartRegex} THEN 2.0 ELSE 0 END
          + CASE WHEN array_to_string(${itemsTable.tags}, ' ') ~* ${wordStartRegex} THEN 1.5 ELSE 0 END
          + CASE WHEN ${itemsTable.url} ILIKE ${likePattern} ESCAPE '\\' THEN 1.0 ELSE 0 END
          + CASE WHEN coalesce(${collectionsTable.title}, '') ~* ${wordStartRegex}
                   OR coalesce(${parentCollection.title}, '') ~* ${wordStartRegex} THEN 0.75 ELSE 0 END
        )`
      : sql<number>`(
          coalesce(ts_rank_cd(${itemsTable.searchVector}, websearch_to_tsquery('english', ${trimmed})), 0) * 2.0
          + CASE WHEN ${itemsTable.title} ~* ${wordStartRegex} THEN 2.0 ELSE 0 END
          + CASE WHEN array_to_string(${itemsTable.tags}, ' ') ~* ${wordStartRegex} THEN 1.5 ELSE 0 END
          + CASE WHEN ${itemsTable.url} ILIKE ${likePattern} ESCAPE '\\' THEN 1.0 ELSE 0 END
        )`;

    const conditions = [visibleToUser, or(ftsMatch, substringMatch)];

    if (options?.collectionId) {
      conditions.push(
        or(
          eq(collectionsTable.id, options.collectionId),
          eq(collectionsTable.parentId, options.collectionId),
        ),
      );
    }

    const rows = await db
      .select({
        ...searchItemColumns,
        rootCollectionId: sql<
          string | null
        >`COALESCE(${parentCollection.id}, ${collectionsTable.id})`,
        rootCollectionTitle: sql<
          string | null
        >`COALESCE(${parentCollection.title}, ${collectionsTable.title})`,
        subCollectionId: sql<
          string | null
        >`CASE WHEN ${collectionsTable.parentId} IS NOT NULL THEN ${collectionsTable.id} ELSE NULL END`,
        subCollectionTitle: sql<
          string | null
        >`CASE WHEN ${collectionsTable.parentId} IS NOT NULL THEN ${collectionsTable.title} ELSE NULL END`,
        rank: rankExpr,
      })
      .from(itemsTable)
      .leftJoin(
        collectionItemsTable,
        eq(itemsTable.id, collectionItemsTable.itemId),
      )
      .leftJoin(collectionsTable, accessibleCollectionJoin)
      .leftJoin(
        parentCollection,
        eq(collectionsTable.parentId, parentCollection.id),
      )
      .where(and(...conditions))
      .orderBy(desc(rankExpr), desc(itemsTable.createdAt))
      .limit(limit * 3);

    // Deduplicate lexical hits (prefer non-Bookmark root collection)
    type SearchRow = Omit<(typeof rows)[number], "rank"> & {
      collectionId: string | null;
      collectionTitle: string | null;
    };

    const dedupeRows = (
      inputRows: Array<
        Omit<(typeof rows)[number], "rank"> | (typeof rows)[number]
      >,
    ): SearchRow[] => {
      const map = new Map<string, SearchRow>();
      for (const row of inputRows) {
        const { rootCollectionId, rootCollectionTitle } = row;
        const rest = { ...row };
        if ("rank" in rest) {
          delete (rest as { rank?: number }).rank;
        }
        const entry: SearchRow = {
          ...(rest as Omit<(typeof rows)[number], "rank">),
          rootCollectionId,
          rootCollectionTitle,
          collectionId: rootCollectionId,
          collectionTitle: rootCollectionTitle,
        };
        const existing = map.get(row.id);
        const isBookmark =
          rootCollectionTitle?.trim().toLowerCase() === "bookmark" ||
          rootCollectionTitle?.trim().toLowerCase() === "bookmarks";

        if (!existing) {
          map.set(row.id, entry);
        } else {
          const existingIsBookmark =
            existing.collectionTitle?.trim().toLowerCase() === "bookmark" ||
            existing.collectionTitle?.trim().toLowerCase() === "bookmarks";
          if (
            rootCollectionId &&
            (!existing.collectionId || (existingIsBookmark && !isBookmark))
          ) {
            map.set(row.id, entry);
          }
        }
      }
      return Array.from(map.values());
    };

    const lexicalResults = dedupeRows(rows).slice(0, limit);

    // Hybrid Phase 2: fuse local EmbeddingGemma cosine similarity with lexical hits via RRF.
    // Non-fatal: if embeddings are disabled, not yet backfilled, or fail, lexical results return untouched.
    if (!embeddingService.isEnabled) {
      return lexicalResults;
    }

    try {
      await vectorIndexService.ensureLoaded();
      if (vectorIndexService.size === 0) {
        return lexicalResults;
      }

      // Compute exact RBAC + collection-scoped candidate item IDs
      const scopeConditions = [visibleToUser];
      if (options?.collectionId) {
        scopeConditions.push(
          or(
            eq(collectionsTable.id, options.collectionId),
            eq(collectionsTable.parentId, options.collectionId),
          )!,
        );
      }

      const [queryVector, allowedRows] = await Promise.all([
        embeddingService.embedQuery(trimmed),
        db
          .selectDistinct({ id: itemsTable.id })
          .from(itemsTable)
          .leftJoin(
            collectionItemsTable,
            eq(itemsTable.id, collectionItemsTable.itemId),
          )
          .leftJoin(collectionsTable, accessibleCollectionJoin)
          .where(and(...scopeConditions)),
      ]);

      const allowedIds = new Set(allowedRows.map((r) => r.id));
      const { textHits, imageHits } = await vectorIndexService.search(
        queryVector,
        {
          allowedIds,
          limit: limit * 2,
          minTextScore: 0.28,
          minImageScore: 0.22,
        },
      );

      if (textHits.length === 0 && imageHits.length === 0) {
        return lexicalResults;
      }

      const byId = new Map<string, SearchRow>();
      for (const item of lexicalResults) {
        byId.set(item.id, item);
      }

      const missingIds = Array.from(
        new Set([
          ...textHits.map((h) => h.itemId),
          ...imageHits.map((h) => h.itemId),
        ]),
      ).filter((id) => !byId.has(id));

      if (missingIds.length > 0) {
        const missingConditions = [inArray(itemsTable.id, missingIds)];
        if (options?.collectionId) {
          missingConditions.push(
            or(
              eq(collectionsTable.id, options.collectionId),
              eq(collectionsTable.parentId, options.collectionId),
            )!,
          );
        }

        const hydratedRows = await db
          .select({
            ...searchItemColumns,
            rootCollectionId: sql<
              string | null
            >`COALESCE(${parentCollection.id}, ${collectionsTable.id})`,
            rootCollectionTitle: sql<
              string | null
            >`COALESCE(${parentCollection.title}, ${collectionsTable.title})`,
            subCollectionId: sql<
              string | null
            >`CASE WHEN ${collectionsTable.parentId} IS NOT NULL THEN ${collectionsTable.id} ELSE NULL END`,
            subCollectionTitle: sql<
              string | null
            >`CASE WHEN ${collectionsTable.parentId} IS NOT NULL THEN ${collectionsTable.title} ELSE NULL END`,
          })
          .from(itemsTable)
          .leftJoin(
            collectionItemsTable,
            eq(itemsTable.id, collectionItemsTable.itemId),
          )
          .leftJoin(collectionsTable, accessibleCollectionJoin)
          .leftJoin(
            parentCollection,
            eq(collectionsTable.parentId, parentCollection.id),
          )
          .where(and(...missingConditions));

        for (const item of dedupeRows(hydratedRows)) {
          byId.set(item.id, item);
        }
      }

      // Reciprocal Rank Fusion (k = 60) across lexical + text vector + image vector
      const K = 60;
      const rrfScores = new Map<string, number>();

      lexicalResults.forEach((item, index) => {
        rrfScores.set(
          item.id,
          (rrfScores.get(item.id) ?? 0) + 1.25 / (K + index + 1),
        );
      });

      textHits.forEach((hit, index) => {
        if (!byId.has(hit.itemId)) return;
        rrfScores.set(
          hit.itemId,
          (rrfScores.get(hit.itemId) ?? 0) + 1.0 / (K + index + 1),
        );
      });

      imageHits.forEach((hit, index) => {
        if (!byId.has(hit.itemId)) return;
        rrfScores.set(
          hit.itemId,
          (rrfScores.get(hit.itemId) ?? 0) + 0.9 / (K + index + 1),
        );
      });

      return Array.from(rrfScores.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([id]) => byId.get(id)!)
        .filter(Boolean);
    } catch (error) {
      logger.warn(
        { err: error },
        "vector search failed; returning lexical results",
      );
      return lexicalResults;
    }
  }

  async getRecents(userId: string, limit: number = 5) {
    // Inherited access: membership lives on the root. For items in a sub-
    // collection, we join user_collections on the parent id.
    const results = await db
      .select({
        ...getTableColumns(itemsTable),
        collectionId: collectionsTable.id,
        collectionTitle: collectionsTable.title,
      })
      .from(itemsTable)
      .innerJoin(
        collectionItemsTable,
        eq(itemsTable.id, collectionItemsTable.itemId),
      )
      .innerJoin(
        collectionsTable,
        eq(collectionItemsTable.collectionId, collectionsTable.id),
      )
      .innerJoin(
        userCollectionsTable,
        and(
          sql`${userCollectionsTable.collectionId} = COALESCE(${collectionsTable.parentId}, ${collectionsTable.id})`,
          eq(userCollectionsTable.userId, userId),
        ),
      )
      .where(eq(itemsTable.creatorId, userId))
      .orderBy(desc(itemsTable.createdAt))
      .limit(limit);

    return results;
  }

  async checkItemExists(url: string, userId: string) {
    // Normalize URL: ensure it starts with https:// or http://
    let normalizedUrl = url.trim();
    if (
      !normalizedUrl.startsWith("http://") &&
      !normalizedUrl.startsWith("https://")
    ) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    const result = await db
      .select({
        itemId: itemsTable.id,
        collectionId: collectionItemsTable.collectionId,
      })
      .from(itemsTable)
      .innerJoin(
        collectionItemsTable,
        eq(itemsTable.id, collectionItemsTable.itemId),
      )
      .innerJoin(
        collectionsTable,
        eq(collectionItemsTable.collectionId, collectionsTable.id),
      )
      .innerJoin(
        userCollectionsTable,
        sql`${userCollectionsTable.collectionId} = COALESCE(${collectionsTable.parentId}, ${collectionsTable.id})`,
      )
      .where(
        and(
          eq(itemsTable.url, normalizedUrl),
          eq(userCollectionsTable.userId, userId),
        ),
      );

    if (result.length === 0) {
      return {
        itemExists: false,
        itemId: null,
        collectionIds: [],
      };
    }

    const itemId = result[0].itemId;
    const itemCollectionIds = result
      .map((row) => row.collectionId)
      .filter((id): id is string => id !== null);

    return {
      itemExists: true,
      itemId,
      collectionIds: itemCollectionIds,
    };
  }

  /**
   * Update item fields (title, tldr, tags)
   * Only the creator can update their items
   */
  async updateItem(
    itemId: string,
    userId: string,
    data: {
      title?: string;
      tldr?: string;
      tags?: string[];
    },
  ) {
    // Verify the user is the creator
    const item = await db.query.itemsTable.findFirst({
      where: eq(itemsTable.id, itemId),
    });

    if (!item) {
      throw new Error("Item not found");
    }

    if (item.creatorId !== userId) {
      throw new Error("Only the creator can edit this item");
    }

    // Build update object with only provided fields
    const updateData: Partial<typeof itemsTable.$inferInsert> = {};

    if (data.title !== undefined) {
      updateData.title = data.title;
    }
    if (data.tldr !== undefined) {
      updateData.tldr = data.tldr;
    }
    if (data.tags !== undefined) {
      updateData.tags = data.tags;
    }

    // Return early if nothing to update
    if (Object.keys(updateData).length === 0) {
      return item;
    }

    // Perform update
    const [updated] = await db
      .update(itemsTable)
      .set(updateData)
      .where(eq(itemsTable.id, itemId))
      .returning();

    // Refresh vector embedding asynchronously after metadata edits
    void vectorIndexService.indexItem(itemId);

    return updated;
  }

  /**
   * Delete an item
   */
  // async deleteItem(itemId: string, userId: string) {
  //   // Check user is owner
  //   const userItem = await db.query.itemsTable.findFirst({
  //     where: and(
  //       eq(userItemsTable.itemId, itemId),
  //       eq(userItemsTable.userId, userId),
  //     ),
  //   });

  //   if (!userItem || userItem.role !== "owner") {
  //     throw new Error("Only owners can delete items");
  //   }

  //   await db.delete(itemsTable).where(eq(itemsTable.id, itemId));

  //   return { success: true };
  // }
}

export const itemService = new ItemService();
