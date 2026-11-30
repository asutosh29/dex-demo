import { randomUUID } from "node:crypto";
import {
  isAiProvider,
  isFreeModel,
  isSupportedModel,
  type AiProvider,
} from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { threadService } from "~/services/thread.service";
import { aiKeyMissing, modelUnsupported } from "~/services/chat/errors";

export class ChatService {
  /**
   * Checks that the user can chat with `model` in `threadId`: the model is in
   * the catalogue (MODEL_UNSUPPORTED), the user has a key for its provider
   * (AI_KEY_MISSING), and the thread is theirs (THREAD_NOT_FOUND; an unknown
   * thread is created for them). Returns the validated provider.
   *
   * The one exception to needing a key: a user with no stored key at all may
   * use the free model, which takes one of their free prompts
   * (FREE_ALLOWANCE_EXHAUSTED when none are left) and marks the run
   * `freeTier`. The caller gives the prompt back if the run fails before any
   * output.
   */
  async prepare(
    userId: string,
    {
      threadId,
      provider,
      model,
    }: { threadId: string; provider: string; model: string },
  ): Promise<{ provider: AiProvider; freeTier: boolean }> {
    if (!isAiProvider(provider) || !isSupportedModel(provider, model)) {
      throw modelUnsupported(provider, model);
    }
    if (await aiKeyService.hasKey(userId, provider)) {
      await threadService.openOrCreate(userId, threadId);
      return { provider, freeTier: false };
    }
    if (
      !isFreeModel(provider, model) ||
      (await aiKeyService.hasAnyKey(userId))
    ) {
      throw aiKeyMissing(provider);
    }

    await freeAllowanceService.consumePrompt(userId);
    try {
      await threadService.openOrCreate(userId, threadId);
    } catch (error) {
      await freeAllowanceService.refundPrompt(userId);
      throw error;
    }
    return { provider, freeTier: true };
  }

  /** Gives each message a server-generated ID; client IDs are never stored. */
  withServerIds<T extends object>(messages: T[]) {
    return messages.map((m) => ({ ...m, id: randomUUID() }));
  }
}

export const chatService = new ChatService();
