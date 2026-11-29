import { MastraError } from "@mastra/core/error";
import { TRPCError } from "@trpc/server";
import { mastra } from "~/mastra/index";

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

type Memory = Awaited<ReturnType<typeof getMastraMemory>>;

/**
 * The single ownership rule: the thread must exist and belong to the user.
 * `action` completes the UNAUTHORIZED message ("view" | "modify" | "delete").
 */
async function requireOwnedThread(
  memory: Memory,
  userId: string,
  threadId: string,
  action: "view" | "modify" | "delete",
) {
  const thread = await memory.getThreadById({ threadId });
  if (!thread) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Thread not found" });
  }
  if (thread.resourceId !== userId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: `You do not have permission to ${action} this thread`,
    });
  }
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
   * Ensures `threadId` can be used by the user: an existing thread must
   * belong to them, and an unknown ID is created as their thread.
   */
  async openOrCreate(userId: string, threadId: string) {
    const memory = await getMastraMemory();
    const existing = await memory.getThreadById({ threadId });
    if (!existing) {
      // TODO: Handle the non existent threads on frontend rather than creating it on backend
      try {
        return await memory.createThread({ threadId, resourceId: userId });
      } catch (error) {
        // Another user created this thread ID between the lookup and here.
        if (isResourceMismatch(error)) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "You do not have permission to view this thread",
          });
        }
        throw error;
      }
    }
    return requireOwnedThread(memory, userId, threadId, "view");
  }

  async getHistory(userId: string, threadId: string) {
    await this.openOrCreate(userId, threadId);
    const memory = await getMastraMemory();
    const { messages } = await memory.recall({ threadId, perPage: false });
    return { messages };
  }

  async rename(userId: string, threadId: string, title: string) {
    const memory = await getMastraMemory();
    await requireOwnedThread(memory, userId, threadId, "modify");
    // Mastra's Memory API does not expose native updateThread.
    // Clone the thread under a new id with the updated title, delete the old one.
    const { thread: cloned } = await memory.cloneThread({
      sourceThreadId: threadId,
      title,
      resourceId: userId,
    });
    await memory.deleteThread(threadId);
    return cloned;
  }

  async delete(userId: string, threadId: string) {
    const memory = await getMastraMemory();
    await requireOwnedThread(memory, userId, threadId, "delete");
    await memory.deleteThread(threadId);
    return { success: true };
  }
}

export const threadService = new ThreadService();
