import { eq, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
} from "~/db/schema";
import { logger } from "~/lib/logger";
import { getOembedData } from "~/services/utils/ogp";
import { embeddingService } from "./embedding.service";

export interface VectorHit {
  itemId: string;
  score: number;
}

export interface MultimodalVectorSearchResult {
  textHits: VectorHit[];
  imageHits: VectorHit[];
}

const RICH_THUMBNAIL_URL_REGEX =
  /^https?:\/\/(?:www\.|mobile\.)?(?:(?:x|twitter)\.com\/[^/?#]+\/status\/\d+|recent\.design\/i\/[a-z0-9]+)/i;

function dotProduct(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i]! * b[i]!;
  }
  return sum;
}

export interface VectorSearchOptions {
  allowedIds: Set<string>;
  limit?: number;
  minTextScore?: number;
  minImageScore?: number;
}

/**
 * Multimodal vector store contract designed to be swappable for Redis / pgvector later.
 */
export interface VectorStore {
  readonly size: number;
  readonly textSize: number;
  readonly imageSize: number;
  upsertText(itemId: string, vector: number[]): void;
  upsertImage(itemId: string, vector: number[] | null): void;
  replaceAll(
    textVectors: Map<string, Float32Array>,
    imageVectors: Map<string, Float32Array>,
  ): void;
  delete(itemId: string): void;
  search(
    queryVector: number[],
    options: VectorSearchOptions,
  ): MultimodalVectorSearchResult;
}

export class InMemoryVectorStore implements VectorStore {
  private textVectors = new Map<string, Float32Array>();
  private imageVectors = new Map<string, Float32Array>();

  get size(): number {
    return Math.max(this.textVectors.size, this.imageVectors.size);
  }

  get textSize(): number {
    return this.textVectors.size;
  }

  get imageSize(): number {
    return this.imageVectors.size;
  }

  upsertText(itemId: string, vector: number[]): void {
    if (vector.length === 0) return;
    this.textVectors.set(itemId, Float32Array.from(vector));
  }

  upsertImage(itemId: string, vector: number[] | null): void {
    if (!vector || vector.length === 0) {
      this.imageVectors.delete(itemId);
      return;
    }
    this.imageVectors.set(itemId, Float32Array.from(vector));
  }

  replaceAll(
    textVectors: Map<string, Float32Array>,
    imageVectors: Map<string, Float32Array>,
  ): void {
    this.textVectors = textVectors;
    this.imageVectors = imageVectors;
  }

  delete(itemId: string): void {
    this.textVectors.delete(itemId);
    this.imageVectors.delete(itemId);
  }

  search(
    queryVector: number[],
    options: VectorSearchOptions,
  ): MultimodalVectorSearchResult {
    if (this.size === 0 || options.allowedIds.size === 0) {
      return { textHits: [], imageHits: [] };
    }

    const qVec = Float32Array.from(queryVector);
    const limit = options.limit ?? 30;
    const minTextScore = options.minTextScore ?? 0.28;
    const minImageScore = options.minImageScore ?? 0.22;

    const textHits: VectorHit[] = [];
    const imageHits: VectorHit[] = [];

    for (const itemId of options.allowedIds) {
      const tVec = this.textVectors.get(itemId);
      if (tVec && tVec.length === qVec.length) {
        const score = dotProduct(qVec, tVec);
        if (score >= minTextScore) {
          textHits.push({ itemId, score });
        }
      }

      const iVec = this.imageVectors.get(itemId);
      if (iVec && iVec.length === qVec.length) {
        const score = dotProduct(qVec, iVec);
        if (score >= minImageScore) {
          imageHits.push({ itemId, score });
        }
      }
    }

    textHits.sort((a, b) => b.score - a.score);
    imageHits.sort((a, b) => b.score - a.score);

    return {
      textHits: textHits.slice(0, limit),
      imageHits: imageHits.slice(0, limit),
    };
  }
}

export class VectorIndexService {
  private readonly store: VectorStore;
  private loadPromise: Promise<void> | null = null;
  private lastLoadedAt = 0;
  private readonly reloadIntervalMs = 30_000;

  constructor(store: VectorStore = new InMemoryVectorStore()) {
    this.store = store;
  }

  get size(): number {
    return this.store.size;
  }

  async ensureLoaded(): Promise<void> {
    if (
      this.lastLoadedAt > 0 &&
      Date.now() - this.lastLoadedAt < this.reloadIntervalMs
    ) {
      return;
    }
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const rows = await db
          .select({
            id: itemsTable.id,
            textEmbedding: itemsTable.textEmbedding,
            imageEmbedding: itemsTable.imageEmbedding,
          })
          .from(itemsTable)
          .where(
            or(
              isNotNull(itemsTable.textEmbedding),
              isNotNull(itemsTable.imageEmbedding),
            ),
          );

        const nextText = new Map<string, Float32Array>();
        const nextImage = new Map<string, Float32Array>();
        for (const row of rows) {
          if (row.textEmbedding && row.textEmbedding.length > 0) {
            nextText.set(row.id, Float32Array.from(row.textEmbedding));
          }
          if (row.imageEmbedding && row.imageEmbedding.length > 0) {
            nextImage.set(row.id, Float32Array.from(row.imageEmbedding));
          }
        }
        this.store.replaceAll(nextText, nextImage);
        this.lastLoadedAt = Date.now();
        logger.info(
          {
            textIndexed: this.store.textSize,
            imageIndexed: this.store.imageSize,
          },
          "hydrated in-memory multimodal vector index from Postgres",
        );
      })().finally(() => {
        this.loadPromise = null;
      });
    }
    return this.loadPromise;
  }

  upsertText(itemId: string, vector: number[]): void {
    this.store.upsertText(itemId, vector);
  }

  upsertImage(itemId: string, vector: number[] | null): void {
    this.store.upsertImage(itemId, vector);
  }

  delete(itemId: string): void {
    this.store.delete(itemId);
  }

  /**
   * Cosine similarity search across both text and image vectors (shared 768-dim space),
   * strictly restricted to `allowedIds` so RBAC & collection scopes are always respected.
   */
  async search(
    queryVector: number[],
    options: VectorSearchOptions,
  ): Promise<MultimodalVectorSearchResult> {
    await this.ensureLoaded();
    return this.store.search(queryVector, options);
  }

  /**
   * Computes and persists EmbeddingGemma 2 text + optional image vectors for a single item,
   * then updates the in-memory index. Image failures never block text indexing.
   */
  async indexItem(
    itemId: string,
    options?: { imageDescription?: string | null },
  ): Promise<{ textOk: boolean; imageOk: boolean }> {
    if (!embeddingService.isEnabled) {
      return { textOk: false, imageOk: false };
    }

    try {
      const item = await db.query.itemsTable.findFirst({
        where: eq(itemsTable.id, itemId),
      });
      if (!item) return { textOk: false, imageOk: false };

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

      // 1. Mandatory text embedding
      const textVector = await embeddingService.embedDocument({
        title: item.title,
        url: item.url,
        tldr: item.tldr,
        tags: item.tags,
        pageContent: item.pageContent,
        collectionTitles,
        imageDescription: options?.imageDescription,
      });

      // 2. Optional direct image embedding (prefer un-letterboxed thumbnail for recent.design / X)
      let targetImageUrl = item.image;
      if (RICH_THUMBNAIL_URL_REGEX.test(item.url)) {
        try {
          const richMedia = await getOembedData(item.url);
          if (richMedia?.thumbnail_url) {
            targetImageUrl = richMedia.thumbnail_url;
          }
        } catch {
          // Fall back to stored item.image
        }
      }

      const imageVector = targetImageUrl
        ? await embeddingService.embedImageUrl(targetImageUrl)
        : null;

      await db
        .update(itemsTable)
        .set({
          textEmbedding: textVector,
          imageEmbedding: imageVector,
          embeddingModel: embeddingService.modelName,
          embeddingUpdatedAt: new Date(),
        })
        .where(eq(itemsTable.id, itemId));

      this.upsertText(itemId, textVector);
      this.upsertImage(itemId, imageVector);

      return { textOk: true, imageOk: Boolean(imageVector) };
    } catch (error) {
      logger.warn({ err: error, itemId }, "failed to index item embeddings");
      return { textOk: false, imageOk: false };
    }
  }
}

export const vectorIndexService = new VectorIndexService();
