import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { env } from "~/lib/env";
import { logger } from "~/lib/logger";
import { readResponseBytes, safeFetch } from "~/services/utils/safe-fetch";

export interface EmbeddableItem {
  title?: string | null;
  url?: string | null;
  tldr?: string | null;
  tags?: string[] | null;
  pageContent?: string | null;
  collectionTitles?: string[];
  imageDescription?: string | null;
}

type TensorLike = {
  data: Float32Array | number[];
};

type EmbeddingGemmaModel = (
  inputs: Record<string, unknown>,
) => Promise<{ sentence_embedding: TensorLike }>;

type EmbeddingGemmaProcessor = (
  text?: string | string[] | null,
  images?: unknown,
) => Promise<Record<string, unknown>>;

interface LoadedMultimodalRuntime {
  model: EmbeddingGemmaModel;
  processor: EmbeddingGemmaProcessor;
  RawImage: {
    fromBlob: (blob: Blob) => Promise<unknown>;
  };
}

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
 * Builds the structured document text for EmbeddingGemma 2.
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
    parts.push(`Content: ${item.pageContent.trim().slice(0, 3200)}`);
  }

  const body = parts.join("\n") || title;
  return `title: ${title} | text: ${body}`;
}

export function buildEmbeddingQuery(query: string): string {
  return `task: search result | query: ${query.trim()}`;
}

export class EmbeddingService {
  private runtimePromise: Promise<LoadedMultimodalRuntime> | null = null;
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

  private getCacheDir(): string {
    return path.join(os.homedir(), ".cache", "dex-huggingface");
  }

  /**
   * Preloads the local embedding model in the background at server startup.
   * Never throws — logs a clear warning if embeddings are disabled or fail to initialize
   * so operators see the issue immediately instead of discovering it via a crash.
   */
  async warmup(): Promise<boolean> {
    if (!this.isEnabled) {
      logger.warn(
        { provider: env.EMBEDDING_PROVIDER },
        "embeddings are disabled (EMBEDDING_PROVIDER=disabled); semantic search will fall back to lexical search",
      );
      return false;
    }

    if (env.EMBEDDING_PROVIDER === "ollama") {
      logger.info(
        { provider: "ollama", model: env.EMBEDDING_MODEL },
        "using Ollama embedding provider",
      );
      return true;
    }

    try {
      await this.getLocalRuntime();
      return true;
    } catch (err) {
      logger.warn(
        {
          err,
          model: env.EMBEDDING_MODEL,
          dtype: env.EMBEDDING_DTYPE,
          cacheDir: this.getCacheDir(),
        },
        "local embedding model failed to initialize — semantic search is degraded until the model is available (set EMBEDDING_PROVIDER=disabled to silence)",
      );
      return false;
    }
  }

  private async getLocalRuntime(): Promise<LoadedMultimodalRuntime> {
    if (!this.runtimePromise) {
      this.runtimePromise = (async () => {
        const cacheDir = this.getCacheDir();
        logger.info(
          { model: env.EMBEDDING_MODEL, dtype: env.EMBEDDING_DTYPE, cacheDir },
          "loading local EmbeddingGemma 2 ONNX model (text + vision)",
        );
        await mkdir(cacheDir, { recursive: true });

        const {
          AutoConfig,
          AutoModel,
          AutoProcessor,
          RawImage,
          env: hfEnv,
        } = await import("@huggingface/transformers");

        hfEnv.cacheDir = cacheDir;

        const config = (await AutoConfig.from_pretrained(
          env.EMBEDDING_MODEL,
        )) as Record<string, unknown>;
        // Skip the 300M audio encoder so we only load text (270M) + vision (170M)
        if ("audio_config" in config) {
          config.audio_config = null;
        }

        const processor = await AutoProcessor.from_pretrained(
          env.EMBEDDING_MODEL,
        );
        const model = await AutoModel.from_pretrained(env.EMBEDDING_MODEL, {
          config: config as never,
          dtype: env.EMBEDDING_DTYPE,
        });

        this.isLoaded = true;
        logger.info(
          { model: env.EMBEDDING_MODEL },
          "local EmbeddingGemma 2 model ready",
        );

        return {
          model: model as unknown as EmbeddingGemmaModel,
          processor: processor as unknown as EmbeddingGemmaProcessor,
          RawImage: RawImage as unknown as LoadedMultimodalRuntime["RawImage"],
        };
      })().catch((err) => {
        this.runtimePromise = null;
        this.isLoaded = false;
        throw err;
      });
    }
    return this.runtimePromise;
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

    const { model, processor } = await this.getLocalRuntime();
    const inputs = await processor(input);
    const output = await model(inputs);
    return normalizeVector(output.sentence_embedding.data);
  }

  /**
   * Directly embeds an image URL into EmbeddingGemma 2's shared 768-dim vector space.
   * Strictly optional & non-fatal: returns null on fetch/decode failure so text search never fails.
   */
  async embedImageUrl(imageUrl: string): Promise<number[] | null> {
    if (!this.isEnabled || env.EMBEDDING_PROVIDER !== "local") {
      return null;
    }

    const trimmed = imageUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      return null;
    }

    try {
      const response = await safeFetch(trimmed, {
        timeoutMs: 7000,
        maxRedirects: 3,
        headers: {
          Accept: "image/webp,image/png,image/jpeg,image/*;q=0.8",
        },
      });

      if (!response.ok) {
        void response.body?.cancel();
        return null;
      }
      const contentType = response.headers.get("content-type") ?? "";
      // Skip SVGs / non-raster responses that sharp/RawImage cannot decode as photos
      if (!contentType.startsWith("image/") || contentType.includes("svg")) {
        void response.body?.cancel();
        return null;
      }

      const bytes = await readResponseBytes(response, 10 * 1024 * 1024);
      if (bytes.byteLength === 0) {
        return null;
      }
      const blob = new Blob([bytes], { type: contentType });

      const { model, processor, RawImage } = await this.getLocalRuntime();
      const rawImage = await RawImage.fromBlob(blob);
      // EmbeddingGemma 2: pass images directly without any text prefix
      const inputs = await processor(null, rawImage);
      const output = await model(inputs);
      return normalizeVector(output.sentence_embedding.data);
    } catch (error) {
      logger.warn(
        { err: error, imageUrl: trimmed },
        "optional image embedding skipped",
      );
      return null;
    }
  }

  async embedDocument(item: EmbeddableItem): Promise<number[]> {
    return this.embedText(buildEmbeddingDocument(item));
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.embedText(buildEmbeddingQuery(query));
  }
}

export const embeddingService = new EmbeddingService();
