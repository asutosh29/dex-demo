import type { AiProvider } from "~/constants/models";
import type { MastraModelConfig } from "@mastra/core/llm";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

export const DEFAULT_MODEL = "groq/llama-3.3-70b-versatile";

// Provider SDKs return different model spec versions (V2/V3); Mastra's
// `MastraModelConfig` covers both and keeps the declaration emit portable.
const PROVIDERS: Record<
  AiProvider,
  (id: string, opts: { apiKey: string }) => MastraModelConfig
> = {
  openai: (id: string, opts: { apiKey: string }) =>
    createOpenAI({ apiKey: opts.apiKey })(id),
  anthropic: (id: string, opts: { apiKey: string }) =>
    createAnthropic({ apiKey: opts.apiKey })(id),
  groq: (id: string, opts: { apiKey: string }) =>
    createGroq({ apiKey: opts.apiKey })(id),
  // OpenRouter is OpenAI-compatible on Chat Completions, not the Responses
  // API that the default `createOpenAI(...)(id)` model uses.
  openrouter: (id: string, opts: { apiKey: string }) =>
    createOpenAI({
      apiKey: opts.apiKey,
      baseURL: "https://openrouter.ai/api/v1",
    }).chat(id),
  google: (id: string, opts: { apiKey: string }) =>
    createGoogleGenerativeAI({ apiKey: opts.apiKey })(id),
};

export function resolveModel(
  provider: AiProvider,
  modelId: string,
  apiKey: string,
): MastraModelConfig {
  const factory = PROVIDERS[provider];
  if (!factory) throw new Error(`Unsupported provider: ${provider}`);

  // Clean the "provider/model_id" format if the frontend sends it
  let cleanModelId = modelId;
  const prefix = `${provider}/`;
  if (modelId.startsWith(prefix)) {
    cleanModelId = modelId.slice(prefix.length);
  }

  return factory(cleanModelId, { apiKey });
}
