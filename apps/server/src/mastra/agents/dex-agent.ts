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
  isFreeModel,
  isSupportedModel,
  type AiProvider,
} from "~/constants/models";
import { freeModelApiKey } from "~/services/free-allowance.service";
import { StripReasoningProcessor } from "../processors/strip-reasoning";
import { RepeatFailureGuardProcessor } from "../processors/repeat-failure-guard";
import { webFetch } from "../tools/web-fetch-tool";
import { modelUnsupported } from "~/services/chat/errors";

/*
 ** Request Context Schema
 * This schema is used to pass request-scoped data to the agent.
 * This is the entry point to inject any user specific information.
 */

export const dexRequestContextSchema = z.object({
  userName: z.string().describe("First name or display name of the user"),
  provider: z
    .enum(AI_PROVIDERS)
    .describe("The AI provider selected by the user"),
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
  model: async ({ requestContext, mastra }) => {
    const provider = requestContext?.get("provider") as AiProvider | undefined;
    const modelId = requestContext?.get("model") as string | undefined;
    const userId = requestContext?.get("userId") as string | undefined;

    const logger = mastra?.getLogger();
    if (!provider || !modelId || !userId) {
      logger?.warn(
        "Failed to resolve dynamic model for user, using default model.",
      );
      return DEFAULT_MODEL;
    }

    // A user's request never falls back to the server-funded default model:
    // key and model problems are domain errors the chat boundary reports.
    if (!isSupportedModel(provider, modelId)) {
      throw modelUnsupported(provider, modelId);
    }
    // Only the chat route sets `freeTier`, after taking a free prompt; the
    // client can't supply request context.
    const freeTier = requestContext?.get("freeTier") === true;
    const apiKey =
      freeTier && isFreeModel(provider, modelId)
        ? freeModelApiKey()
        : await aiKeyService.getDecryptedKey(userId, provider);
    const model = resolveModel(provider, modelId, apiKey);
    logger?.info("Resolved model", { provider, modelId });
    return model;
  },

  tools: { webSearch, webFetch, ...agentService.getTools() },
  memory: new Memory({
    options: {
      generateTitle: true,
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
