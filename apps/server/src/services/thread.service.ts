import { MastraError } from "@mastra/core/error";
import { TRPCError } from "@trpc/server";
import { mastra } from "~/mastra/index";
import { threadNotFound } from "~/services/thread/errors";

async function getMastraMemory() {
  const agent = mastra.getAgent("dexAgent");
  if (!agent) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Dex Agent not found instance",
    });
  }
  const memory = await agent.getMemory();
  if (!memory) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Memory configuration not found on Dex Agent",
    });
  }
  return memory;
}

/**
 * The single ownership guard: returns the thread when it exists and belongs
 * to the user. A missing thread and someone else's thread both throw
 * `THREAD_NOT_FOUND`, so a caller can never learn that a thread exists.
 */
export async function requireOwnedThread(userId: string, threadId: string) {
  const memory = await getMastraMemory();
  const thread = await memory.getThreadById({ threadId });
  if (!thread || thread.resourceId !== userId) throw threadNotFound(threadId);
  return thread;
}

/** Storage refused to save a thread that already belongs to another user. */
function isResourceMismatch(error: unknown) {
  return (
    error instanceof MastraError && error.id.endsWith("_RESOURCE_ID_MISMATCH")
  );
}

export class ThreadService {
  async create(userId: string, title?: string) {
    const memory = await getMastraMemory();
    // Let mastra auto-generate the threadId since we don't pass one
    const thread = await memory.createThread({ resourceId: userId, title });
    return {
      threadId: thread.id,
      title: thread.title,
      createdAt: thread.createdAt,
    };
  }

  async list(userId: string, page: number, perPage: number) {
    const memory = await getMastraMemory();
    return memory.listThreads({
      filter: { resourceId: userId },
      page,
      perPage,
      orderBy: { field: "createdAt", direction: "DESC" },
    });
  }

  /**
   * Opens `threadId` for the user's chat message: an existing thread must
   * pass the ownership guard, and an unknown ID is created as their thread
   * (the first chat message is the only other way a thread starts).
   */
  async openOrCreate(userId: string, threadId: string) {
    const memory = await getMastraMemory();
    const existing = await memory.getThreadById({ threadId });
    if (existing) return requireOwnedThread(userId, threadId);
    try {
      return await memory.createThread({ threadId, resourceId: userId });
    } catch (error) {
      // Another user created this thread ID between the lookup and here.
      if (isResourceMismatch(error)) throw threadNotFound(threadId);
      throw error;
    }
  }

  async getHistory(userId: string, threadId: string) {
    await requireOwnedThread(userId, threadId);
    const memory = await getMastraMemory();
    const { messages } = await memory.recall({ threadId, perPage: false });
    return { messages };
  }

  /** Renames in place: the thread keeps its ID, messages and metadata. */
  async rename(userId: string, threadId: string, title: string) {
    await requireOwnedThread(userId, threadId);
    const memory = await getMastraMemory();
    return memory.updateThread({ id: threadId, title });
  }

  /** Deletes the thread and its messages. */
  async delete(userId: string, threadId: string) {
    await requireOwnedThread(userId, threadId);
    const memory = await getMastraMemory();
    await memory.deleteThread(threadId);
    return { success: true };
  }
}

export const threadService = new ThreadService();
