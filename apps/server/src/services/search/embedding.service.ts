import os from "node:os";
import path from "node:path";
import { env } from "~/lib/env";
import { logger } from "~/lib/logger";

export interface EmbeddableItem {
  title?: string | null;
  url?: string | null;
  tldr?: string | null;
  tags?: string[] | null;
  pageContent?: string | null;
  collectionTitles?: string[];
  /** Optional visual caption from image pipeline; never required for text embedding. */
  imageDescription?: string | null;
}

type FeatureExtractionOutput = {
  data: Float32Array | number[];
};

type FeatureExtractionPipeline = (
  input: string | string[],
  options?: { pooling?: "mean" | "cls" | "none"; normalize?: boolean },
) => Promise<FeatureExtractionOutput>;

function normalizeVector(values: ArrayLike<number>): number[] {
  let normSq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (!Number.isFinite(norm) || norm === 0) {
    return Array.from(values);
  }
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = values[i]! / norm;
  }
  return out;
}

function extractUrlTokens(url: string | null | undefined): string {
  if (!url) return "";
  return url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();
}

/**
 * Builds the structured document text for EmbeddingGemma.
 * Uses EmbeddingGemma's recommended document prompt format:
 * `title: <title> | text: <content>`
 */
export function buildEmbeddingDocument(item: EmbeddableItem): string {
  const title = item.title?.trim() || "none";
  const parts: string[] = [];

  if (item.collectionTitles && item.collectionTitles.length > 0) {
    parts.push(`Collections: ${item.collectionTitles.join(", ")}`);
  }
  if (item.tags && item.tags.length > 0) {
    parts.push(`Tags: ${item.tags.join(", ")}`);
  }
  if (item.tldr?.trim()) {
    parts.push(`Summary: ${item.tldr.trim()}`);
  }
  const urlTokens = extractUrlTokens(item.url);
  if (urlTokens) {
    parts.push(`Source: ${urlTokens}`);
  }
  if (item.imageDescription?.trim()) {
    parts.push(`Visual: ${item.imageDescription.trim()}`);
  }
  if (item.pageContent?.trim()) {
    // Keep within EmbeddingGemma's 2048-token budget alongside metadata
    parts.push(`Content: ${item.pageContent.trim().slice(0, 2400)}`);
  }

  const body = parts.join("\n") || title;
  return `title: ${title} | text: ${body}`;
}

export function buildEmbeddingQuery(query: string): string {
  return `task: search result | query: ${query.trim()}`;
}

export class EmbeddingService {
  private extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
  private isLoaded = false;

  get modelName(): string {
    return env.EMBEDDING_MODEL;
  }

  get isEnabled(): boolean {
    return env.EMBEDDING_PROVIDER !== "disabled";
  }

  get isReady(): boolean {
    return env.EMBEDDING_PROVIDER === "ollama" || this.isLoaded;
  }

  private async getLocalExtractor(): Promise<FeatureExtractionPipeline> {
    if (!this.extractorPromise) {
      this.extractorPromise = (async () => {
        logger.info(
          { model: env.EMBEDDING_MODEL, dtype: env.EMBEDDING_DTYPE },
          "loading local EmbeddingGemma ONNX model",
        );
        const { env: hfEnv, pipeline } =
          await import("@huggingface/transformers");
        hfEnv.cacheDir = path.join(os.homedir(), ".cache", "dex-huggingface");
        const extractor = (await pipeline(
          "feature-extraction",
          env.EMBEDDING_MODEL,
          { dtype: env.EMBEDDING_DTYPE },
        )) as unknown as FeatureExtractionPipeline;
        this.isLoaded = true;
        logger.info(
          { model: env.EMBEDDING_MODEL },
          "local EmbeddingGemma model ready",
        );
        return extractor;
      })().catch((err) => {
        this.extractorPromise = null;
        this.isLoaded = false;
        throw err;
      });
    }
    return this.extractorPromise;
  }

  private async embedViaOllama(input: string): Promise<number[]> {
    const baseUrl = (env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(
      /\/$/,
      "",
    );
    const response = await fetch(`${baseUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.EMBEDDING_MODEL,
        input,
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama embed failed with HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      embeddings?: number[][];
      embedding?: number[];
    };
    const raw = payload.embeddings?.[0] ?? payload.embedding;
    if (!raw || raw.length === 0) {
      throw new Error("Ollama embed returned an empty vector");
    }
    return normalizeVector(raw);
  }

  async embedText(input: string): Promise<number[]> {
    if (!this.isEnabled) {
      throw new Error(
        "Embeddings are disabled via EMBEDDING_PROVIDER=disabled",
      );
    }

    if (env.EMBEDDING_PROVIDER === "ollama") {
      return this.embedViaOllama(input);
    }

    const extractor = await this.getLocalExtractor();
    const output = await extractor(input, {
      pooling: "mean",
      normalize: true,
    });
    return normalizeVector(output.data);
  }

  async embedDocument(item: EmbeddableItem): Promise<number[]> {
    return this.embedText(buildEmbeddingDocument(item));
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.embedText(buildEmbeddingQuery(query));
  }
}

export const embeddingService = new EmbeddingService();
