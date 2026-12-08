import { eq, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
} from "~/db/schema";
import { logger } from "~/lib/logger";
import { embeddingService } from "./embedding.service";

export interface VectorHit {
  itemId: string;
  score: number;
}

function dotProduct(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i]! * b[i]!;
  }
  return sum;
}

export class VectorIndexService {
  private vectors = new Map<string, Float32Array>();
  private loadPromise: Promise<void> | null = null;
  private loaded = false;

  get size(): number {
    return this.vectors.size;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const rows = await db
          .select({
            id: itemsTable.id,
            textEmbedding: itemsTable.textEmbedding,
          })
          .from(itemsTable)
          .where(isNotNull(itemsTable.textEmbedding));

        for (const row of rows) {
          if (row.textEmbedding && row.textEmbedding.length > 0) {
            this.vectors.set(row.id, Float32Array.from(row.textEmbedding));
          }
        }
        this.loaded = true;
        logger.info(
          { indexedItems: this.vectors.size },
          "hydrated in-memory vector index from Postgres",
        );
      })().catch((err) => {
        this.loadPromise = null;
        throw err;
      });
    }
    return this.loadPromise;
  }

  upsert(itemId: string, vector: number[]): void {
    if (vector.length === 0) return;
    this.vectors.set(itemId, Float32Array.from(vector));
  }

  delete(itemId: string): void {
    this.vectors.delete(itemId);
  }

  /**
   * Cosine similarity search (vectors are L2-normalized, so dot product == cosine similarity)
   * strictly restricted to `allowedIds` so RBAC & collection scopes are always respected.
   */
  async search(
    queryVector: number[],
    options: {
      allowedIds: Set<string>;
      limit?: number;
      minScore?: number;
    },
  ): Promise<VectorHit[]> {
    await this.ensureLoaded();
    if (this.vectors.size === 0 || options.allowedIds.size === 0) {
      return [];
    }

    const qVec = Float32Array.from(queryVector);
    const limit = options.limit ?? 30;
    const minScore = options.minScore ?? 0.28;
    const hits: VectorHit[] = [];

    for (const itemId of options.allowedIds) {
      const vec = this.vectors.get(itemId);
      if (!vec || vec.length !== qVec.length) continue;
      const score = dotProduct(qVec, vec);
      if (score >= minScore) {
        hits.push({ itemId, score });
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  /**
   * Computes and persists the EmbeddingGemma vector for a single item,
   * then updates the in-memory index. Safe to fire-and-forget.
   */
  async indexItem(
    itemId: string,
    options?: { imageDescription?: string | null },
  ): Promise<boolean> {
    if (!embeddingService.isEnabled) return false;

    try {
      const item = await db.query.itemsTable.findFirst({
        where: eq(itemsTable.id, itemId),
      });
      if (!item) return false;

      const parentCollection = alias(collectionsTable, "parent_collection");
      const placementRows = await db
        .select({
          title: collectionsTable.title,
          parentTitle: parentCollection.title,
        })
        .from(collectionItemsTable)
        .innerJoin(
          collectionsTable,
          eq(collectionItemsTable.collectionId, collectionsTable.id),
        )
        .leftJoin(
          parentCollection,
          eq(collectionsTable.parentId, parentCollection.id),
        )
        .where(eq(collectionItemsTable.itemId, itemId));

      const collectionTitles = Array.from(
        new Set(
          placementRows
            .flatMap((r) => [r.parentTitle, r.title])
            .filter((t): t is string => Boolean(t && t.trim())),
        ),
      );

      const vector = await embeddingService.embedDocument({
        title: item.title,
        url: item.url,
        tldr: item.tldr,
        tags: item.tags,
        pageContent: item.pageContent,
        collectionTitles,
        imageDescription: options?.imageDescription,
      });

      await db
        .update(itemsTable)
        .set({
          textEmbedding: vector,
          embeddingModel: embeddingService.modelName,
          embeddingUpdatedAt: new Date(),
        })
        .where(eq(itemsTable.id, itemId));

      this.upsert(itemId, vector);
      return true;
    } catch (error) {
      logger.warn({ err: error, itemId }, "failed to index item embedding");
      return false;
    }
  }
}

export const vectorIndexService = new VectorIndexService();
