import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { z } from "zod";
import { DEX_PROMPT } from "./dex-prompt";
import { webSearch } from "../tools/web-search-tool";
import { agentService } from "~/services/agent.service";
import { aiKeyService } from "~/services/ai-key.service";
import { resolveModel, DEFAULT_MODEL } from "~/lib/model-resolver";
import {
  AI_PROVIDERS,
  FREE_PROVIDER,
  isAiProvider,
  isSupportedModel,
} from "~/constants/models";
import {
  isFreeModel,
  resolveFreeModel,
} from "~/services/free-allowance/free-model";
import { StripReasoningProcessor } from "../processors/strip-reasoning";
import { RepeatFailureGuardProcessor } from "../processors/repeat-failure-guard";
import { webFetch } from "../tools/web-fetch-tool";
import { modelUnsupported } from "~/services/chat/errors";
import {
  RATE_LIMIT_WAIT_KEY,
  type RunStatus,
} from "~/services/chat/run-status";
import type { MastraModelConfig } from "@mastra/core/llm";
import type { Mastra } from "@mastra/core/mastra";

/*
 ** Request Context Schema
 * This schema is used to pass request-scoped data to the agent.
 * This is the entry point to inject any user specific information.
 */

export const dexRequestContextSchema = z.object({
  userName: z.string().describe("First name or display name of the user"),
  provider: z
    .enum([...AI_PROVIDERS, FREE_PROVIDER])
    .describe("The AI provider selected by the user, or `free`"),
  model: z
    .string()
    .describe("The specific model ID to request from the provider"),
  userId: z.string().describe("The unique Better-Auth ID of the user"),
  freeTier: z
    .boolean()
    .optional()
    .describe(
      "Set by the chat route when the run uses a keyless user's free prompt",
    ),
});

/**
 * The model the user chose, with their key (or the free key). With
 * `reportWaits`, a 429 that Mastra retries is reported to the chat route's
 * listener in the request context.
 */
async function resolveUserModel(
  {
    requestContext,
    mastra,
  }: {
    // The agent's typed request context and the title model's untyped one.
    requestContext?: { get(key: string): unknown };
    mastra?: Mastra;
  },
  { reportWaits }: { reportWaits: boolean },
): Promise<MastraModelConfig> {
  const provider = requestContext?.get("provider") as string | undefined;
  const modelId = requestContext?.get("model") as string | undefined;
  const userId = requestContext?.get("userId") as string | undefined;

  const logger = mastra?.getLogger();
  if (!provider || !modelId || !userId) {
    logger?.warn(
      "Failed to resolve dynamic model for user, using default model.",
    );
    return DEFAULT_MODEL;
  }

  const onWait = requestContext?.get(RATE_LIMIT_WAIT_KEY);
  const onRateLimitWait =
    reportWaits && typeof onWait === "function"
      ? (onWait as (status: RunStatus) => void)
      : undefined;

  // Only the chat route sets `freeTier`, after checking the user may use the
  // free model; the client can't supply request context.
  if (provider === FREE_PROVIDER) {
    if (
      requestContext?.get("freeTier") !== true ||
      !isFreeModel(provider, modelId)
    ) {
      throw modelUnsupported(provider, modelId);
    }
    logger?.info("Resolved free model", { modelId });
    return resolveFreeModel({ onRateLimitWait });
  }

  // A user's request never falls back to the server-funded default model:
  // key and model problems are domain errors the chat boundary reports.
  if (!isAiProvider(provider) || !isSupportedModel(provider, modelId)) {
    throw modelUnsupported(provider, modelId);
  }
  const apiKey = await aiKeyService.getDecryptedKey(userId, provider);
  const model = resolveModel(provider, modelId, apiKey, { onRateLimitWait });
  logger?.info("Resolved model", { provider, modelId });
  return model;
}

export const dexAgent = new Agent({
  id: "dex-agent",
  name: "Dex Agent",
  description: "A helpful assistant for managing collections and items in Dex",
  requestContextSchema: dexRequestContextSchema,
  // Entry point for user specfic information
  instructions: async ({ requestContext }) => {
    const userName = requestContext?.get("userName");
    if (!userName) return DEX_PROMPT;
    return `${DEX_PROMPT}\n\nYou are currently helping ${userName}. Personalize your responses.`;
  },
  inputProcessors: [
    new StripReasoningProcessor(),
    new RepeatFailureGuardProcessor(),
  ],
  model: (args) => resolveUserModel(args, { reportWaits: true }),

  tools: { webSearch, webFetch, ...agentService.getTools() },
  memory: new Memory({
    options: {
      // The title is generated alongside the run, so its waits are not the
      // run's and are not reported.
      generateTitle: {
        model: (args) => resolveUserModel(args, { reportWaits: false }),
      },
      workingMemory: {
        enabled: true,
        scope: "thread",
        template: `
# Execution Plan
- **Primary Objective**: [What the user wants to achieve]
- **Current Phase**: [Planning, Executing, Reviewing]
- **Current Goal**: [Current task you are working on]

## Task List (Todos) [Add tasks when needed and mark them off when done]
- [ ] Task 1:
- [ ] Task 2:

## Notepad
- **Key Findings**: [Brief notes]
- **Custom Instruction:** [Custom instruction given by the user]
      `,
      },
    },
  }),
});
