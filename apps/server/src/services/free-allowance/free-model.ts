import type { MastraModelConfig } from "@mastra/core/llm";
import {
  FREE_PROVIDER,
  OPENAI_COMPATIBLE,
  SUPPORTED_MODELS,
} from "~/constants/models";
import { env } from "~/lib/env";
import { resolveModel } from "~/lib/model-resolver";
import type { RunStatus } from "~/services/chat/run-status";

const provider = env.FREE_MODEL_PROVIDER;
const modelId = env.FREE_MODEL;

/**
 * The server-funded free model, from the FREE_MODEL_* env. Chat requests
 * name it as provider `free` with model `id`; it runs on `provider` and
 * `modelId` with the server's own key.
 */
export const freeModel = {
  id: `${FREE_PROVIDER}/${modelId}`,
  modelId,
  name:
    env.FREE_MODEL_NAME ??
    SUPPORTED_MODELS.find(
      (m) => m.provider === provider && m.modelId === modelId,
    )?.name ??
    modelId,
};

/** Whether a chat request's provider and model name the free model. */
export function isFreeModel(requestProvider: string, id: string): boolean {
  return requestProvider === FREE_PROVIDER && id === freeModel.id;
}

/** The free model on the server's key (GROQ_API_KEY unless FREE_MODEL_API_KEY is set). */
export function resolveFreeModel(
  opts: { onRateLimitWait?: (status: RunStatus) => void } = {},
): MastraModelConfig {
  return resolveModel(
    provider,
    modelId,
    env.FREE_MODEL_API_KEY ?? env.GROQ_API_KEY,
    {
      ...opts,
      ...(provider === OPENAI_COMPATIBLE && {
        baseURL: env.FREE_MODEL_ENDPOINT,
      }),
    },
  );
}
