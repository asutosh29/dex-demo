import { randomUUID } from "node:crypto";
import {
  FREE_PROVIDER,
  isAiProvider,
  isSupportedModel,
  type ChatProviderId,
} from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { freeModelNotOffered } from "~/services/free-allowance/errors";
import { isFreeModel } from "~/services/free-allowance/free-model";
import { isFreeAdmin } from "~/services/free-allowance/limits";
import { threadService } from "~/services/thread.service";
import { aiKeyMissing, modelUnsupported } from "~/services/chat/errors";

export class ChatService {
  /**
   * Checks that the user can chat with `model` in `threadId`: the model is in
   * the catalogue (MODEL_UNSUPPORTED), the user has a key for its provider
   * (AI_KEY_MISSING), and the thread is theirs (THREAD_NOT_FOUND; an unknown
   * thread is created for them). Returns the validated provider.
   *
   * The free model (provider `free`) needs no key: it is for users with no
   * stored key at all (FREE_MODEL_NOT_OFFERED otherwise), and always for
   * FREE_UNLIMITED_EMAILS. It takes one of their free prompts
   * (FREE_ALLOWANCE_EXHAUSTED when none are left) unless prompts are
   * unlimited, and marks the run `freeTier`. When `promptTaken`, the caller
   * gives the prompt back if the run fails before any output.
   */
  async prepare(
    user: { id: string; email?: string | null },
    {
      threadId,
      provider,
      model,
    }: { threadId: string; provider: string; model: string },
  ): Promise<{
    provider: ChatProviderId;
    freeTier: boolean;
    promptTaken: boolean;
    unlimitedWebCalls: boolean;
  }> {
    const userId = user.id;
    if (provider === FREE_PROVIDER) {
      if (!isFreeModel(provider, model)) {
        throw modelUnsupported(provider, model);
      }
      const admin = isFreeAdmin(user.email);
      if (!admin && (await aiKeyService.hasAnyKey(userId))) {
        throw freeModelNotOffered();
      }
      const promptTaken = await freeAllowanceService.consumePrompt(
        userId,
        user.email,
      );
      try {
        await threadService.openOrCreate(userId, threadId);
      } catch (error) {
        if (promptTaken) await freeAllowanceService.refundPrompt(userId);
        throw error;
      }
      return {
        provider,
        freeTier: true,
        promptTaken,
        unlimitedWebCalls: admin,
      };
    }

    if (!isAiProvider(provider) || !isSupportedModel(provider, model)) {
      throw modelUnsupported(provider, model);
    }
    if (!(await aiKeyService.hasKey(userId, provider))) {
      throw aiKeyMissing(provider);
    }
    await threadService.openOrCreate(userId, threadId);
    return {
      provider,
      freeTier: false,
      promptTaken: false,
      unlimitedWebCalls: false,
    };
  }

  /** Gives each message a server-generated ID; client IDs are never stored. */
  withServerIds<T extends object>(messages: T[]) {
    return messages.map((m) => ({ ...m, id: randomUUID() }));
  }
}

export const chatService = new ChatService();
