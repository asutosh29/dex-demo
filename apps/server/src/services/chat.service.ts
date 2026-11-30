import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import {
  isAiProvider,
  isSupportedModel,
  type AiProvider,
} from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { threadService } from "~/services/thread.service";
import { threadNotFound } from "~/services/thread/errors";
import { aiKeyMissing, modelUnsupported } from "~/services/chat/errors";

export class ChatService {
  /**
   * Checks that the user can chat with `model` in `threadId`: the model is in
   * the catalogue (MODEL_UNSUPPORTED), the user has a key for its provider
   * (AI_KEY_MISSING), and the thread is theirs (THREAD_NOT_FOUND; an unknown
   * thread is created for them). Returns the validated provider.
   */
  async prepare(
    userId: string,
    {
      threadId,
      provider,
      model,
    }: { threadId: string; provider: string; model: string },
  ): Promise<AiProvider> {
    if (!isAiProvider(provider) || !isSupportedModel(provider, model)) {
      throw modelUnsupported(provider, model);
    }
    if (!(await aiKeyService.hasKey(userId, provider))) {
      throw aiKeyMissing(provider);
    }
    try {
      await threadService.openOrCreate(userId, threadId);
    } catch (error) {
      if (
        error instanceof TRPCError &&
        (error.code === "NOT_FOUND" || error.code === "UNAUTHORIZED")
      ) {
        throw threadNotFound(threadId);
      }
      throw error;
    }
    return provider;
  }

  /** Gives each message a server-generated ID; client IDs are never stored. */
  withServerIds<T extends object>(messages: T[]) {
    return messages.map((m) => ({ ...m, id: randomUUID() }));
  }
}

export const chatService = new ChatService();
