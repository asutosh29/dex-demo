import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { isSupportedModel, type AiProvider } from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { threadService } from "~/services/thread.service";

/** A chat request the user may not make; `status` is the HTTP status. */
export class ChatRequestError extends Error {
  constructor(
    readonly status: 400 | 404,
    message: string,
  ) {
    super(message);
    this.name = "ChatRequestError";
  }
}

export class ChatService {
  /**
   * Checks that the user can chat with `model` in `threadId`: the model is in
   * the catalogue, the user has a key for its provider, and the thread is
   * theirs (an unknown thread is created for them). Throws ChatRequestError
   * otherwise.
   */
  async prepare(
    userId: string,
    {
      threadId,
      provider,
      model,
    }: { threadId: string; provider: AiProvider; model: string },
  ) {
    if (!isSupportedModel(provider, model)) {
      throw new ChatRequestError(400, "Unsupported model");
    }
    if (!(await aiKeyService.hasKey(userId, provider))) {
      throw new ChatRequestError(
        400,
        `No API key stored for provider "${provider}"`,
      );
    }
    try {
      await threadService.openOrCreate(userId, threadId);
    } catch (error) {
      if (
        error instanceof TRPCError &&
        (error.code === "NOT_FOUND" || error.code === "UNAUTHORIZED")
      ) {
        throw new ChatRequestError(404, "Thread not found");
      }
      throw error;
    }
  }

  /** Gives each message a server-generated ID; client IDs are never stored. */
  withServerIds<T extends object>(messages: T[]) {
    return messages.map((m) => ({ ...m, id: randomUUID() }));
  }
}

export const chatService = new ChatService();
