import type {
  ProcessLLMRequestArgs,
  ProcessLLMRequestResult,
  Processor,
} from "@mastra/core/processors";
import {
  AI_PROVIDERS,
  supportsReasoning,
  type AiProvider,
} from "~/constants/models";
import { logger as rootLogger } from "~/lib/logger";

type Prompt = ProcessLLMRequestArgs["prompt"];

export type StripReasoningLogger = {
  debug: (obj: object, msg: string) => void;
};

const isProvider = (value: unknown): value is AiProvider =>
  typeof value === "string" &&
  (AI_PROVIDERS as readonly string[]).includes(value);

/**
 * Removes earlier reasoning parts from the prompt when the active model
 * doesn't support reasoning, so providers don't reject foreign reasoning
 * after a mid-thread model switch.
 *
 * Runs on the outbound prompt (`processLLMRequest`), building new message
 * objects, so Mastra's message list and stored history keep the reasoning.
 * The active model is read from the request context's provider and catalogue
 * model ID.
 */
export class StripReasoningProcessor implements Processor {
  readonly id = "strip-reasoning";
  private readonly logger: StripReasoningLogger;

  constructor({ logger = rootLogger }: { logger?: StripReasoningLogger } = {}) {
    this.logger = logger;
  }

  processLLMRequest({
    prompt,
    requestContext,
  }: ProcessLLMRequestArgs): ProcessLLMRequestResult {
    const provider = requestContext?.get("provider");
    const model = requestContext?.get("model");
    if (
      isProvider(provider) &&
      typeof model === "string" &&
      supportsReasoning(provider, model)
    ) {
      return;
    }

    const {
      prompt: stripped,
      removedParts,
      removedMessages,
    } = stripReasoning(prompt);
    if (removedParts === 0) return;

    this.logger.debug(
      { removedParts, removedMessages },
      "Stripped reasoning for a model without reasoning",
    );
    return { prompt: stripped };
  }
}

function stripReasoning(prompt: Prompt) {
  let removedParts = 0;
  let removedMessages = 0;
  const result: Prompt = [];

  for (const message of prompt) {
    if (message.role !== "assistant") {
      result.push(message);
      continue;
    }
    const content = message.content.filter((p) => p.type !== "reasoning");
    const removed = message.content.length - content.length;
    if (removed === 0) {
      result.push(message);
      continue;
    }
    removedParts += removed;
    // A reply that was only reasoning would be an empty assistant turn.
    if (content.length === 0) {
      removedMessages += 1;
      continue;
    }
    result.push({ ...message, content });
  }

  return { prompt: result, removedParts, removedMessages };
}
