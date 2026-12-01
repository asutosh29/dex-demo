import { OPENAI_COMPATIBLE, type AiProvider } from "~/constants/models";
import type { MastraModelConfig } from "@mastra/core/llm";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { RunStatus } from "~/services/chat/run-status";

export const DEFAULT_MODEL = "groq/llama-3.3-70b-versatile";

type ProviderOptions = {
  apiKey: string;
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
};

// Provider SDKs return different model spec versions (V2/V3); Mastra's
// `MastraModelConfig` covers both and keeps the declaration emit portable.
const PROVIDERS: Record<
  AiProvider | typeof OPENAI_COMPATIBLE,
  (id: string, opts: ProviderOptions) => MastraModelConfig
> = {
  openai: (id, opts) => createOpenAI(opts)(id),
  anthropic: (id, opts) => createAnthropic(opts)(id),
  groq: (id, opts) => createGroq(opts)(id),
  // OpenRouter is OpenAI-compatible on Chat Completions, not the Responses
  // API that the default `createOpenAI(...)(id)` model uses.
  openrouter: (id, opts) =>
    createOpenAI({ ...opts, baseURL: "https://openrouter.ai/api/v1" }).chat(id),
  google: (id, opts) => createGoogleGenerativeAI(opts)(id),
  // Any Chat Completions server at `baseURL` (the free model's endpoint).
  [OPENAI_COMPATIBLE]: (id, opts) => createOpenAI(opts).chat(id),
};

export function resolveModel(
  provider: AiProvider | typeof OPENAI_COMPATIBLE,
  modelId: string,
  apiKey: string,
  {
    baseURL,
    onRateLimitWait,
  }: {
    /** The server to call; required for `openai-compatible`. */
    baseURL?: string;
    /** Called when a call is refused with 429 and Mastra will retry it. */
    onRateLimitWait?: (status: RunStatus) => void;
  } = {},
): MastraModelConfig {
  const factory = PROVIDERS[provider];
  if (!factory) throw new Error(`Unsupported provider: ${provider}`);

  // Clean the "provider/model_id" format if the frontend sends it
  let cleanModelId = modelId;
  const prefix = `${provider}/`;
  if (modelId.startsWith(prefix)) {
    cleanModelId = modelId.slice(prefix.length);
  }

  if (provider === OPENAI_COMPATIBLE && !baseURL) {
    throw new Error(`${OPENAI_COMPATIBLE} needs a baseURL`);
  }

  return factory(cleanModelId, {
    apiKey,
    ...(baseURL && { baseURL }),
    ...(onRateLimitWait && { fetch: reportRateLimitWaits(onRateLimitWait) }),
  });
}

/*
 * Mastra's agent loop (@mastra/core 1.85, stream/aisdk/v5/execute.ts)
 * retries a refused model call with p-retry: 2 retries by default, waiting
 * 1s then 2s, or the provider's Retry-After when longer (capped at 30s).
 */
const MASTRA_MODEL_RETRIES = 2;
const MASTRA_RETRY_MIN_MS = 1000;
const MASTRA_MAX_RETRY_AFTER_MS = 30_000;

/**
 * A fetch for a provider SDK that reports each 429 Mastra will retry, with
 * how long Mastra waits first. Consecutive 429s are counted per model, so
 * the call that exhausts the retries is not reported as a wait.
 */
function reportRateLimitWaits(
  onWait: (status: RunStatus) => void,
): typeof globalThis.fetch {
  let refusals = 0;
  return async (input, init) => {
    const response = await globalThis.fetch(input, init);
    if (response.status !== 429) {
      refusals = 0;
      return response;
    }
    refusals += 1;
    if (refusals <= MASTRA_MODEL_RETRIES) {
      const backoffMs = MASTRA_RETRY_MIN_MS * 2 ** (refusals - 1);
      const retryAfterMs = Math.min(
        retryAfter(response.headers) ?? 0,
        MASTRA_MAX_RETRY_AFTER_MS,
      );
      onWait({
        kind: "rate_limit_wait",
        seconds: Math.ceil(Math.max(backoffMs, retryAfterMs) / 1000),
        reason: "rate_limited",
      });
    }
    return response;
  };
}

/** The provider's requested delay in ms: Retry-After-Ms, then Retry-After. */
function retryAfter(headers: Headers): number | undefined {
  const ms = headers.get("retry-after-ms")?.trim();
  if (ms && /^\d+$/.test(ms)) return Number(ms);
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) && at > Date.now() ? at - Date.now() : undefined;
}
