import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { env } from "~/lib/env";
import { freeUsageTable } from "~/db/schema";
import { FREE_MODEL } from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { freeAllowanceExhausted } from "~/services/free-allowance/errors";
import {
  FREE_PROMPT_LIMIT,
  FREE_WEB_CALL_LIMIT,
} from "~/services/free-allowance/limits";

/** What the model picker shows about the free allowance. */
export type FreeAllowanceStatus = {
  /** Whether the free model is offered: only to users with no stored key. */
  offered: boolean;
  model: string;
  promptLimit: number;
  promptsLeft: number;
};

export class FreeAllowanceService {
  /**
   * Takes one free prompt for the user, or throws FREE_ALLOWANCE_EXHAUSTED.
   * One conditional upsert: the first prompt creates the row, later ones
   * increment it only while under the limit, so parallel requests can't
   * take more than the limit between them.
   */
  async consumePrompt(userId: string): Promise<void> {
    const taken = await db
      .insert(freeUsageTable)
      .values({ userId, promptsUsed: 1 })
      .onConflictDoUpdate({
        target: freeUsageTable.userId,
        set: {
          promptsUsed: sql`${freeUsageTable.promptsUsed} + 1`,
          updatedAt: new Date(),
        },
        setWhere: lt(freeUsageTable.promptsUsed, FREE_PROMPT_LIMIT),
      })
      .returning({ promptsUsed: freeUsageTable.promptsUsed });
    if (!taken.length) throw freeAllowanceExhausted();
  }

  /**
   * Takes one server-funded web call for the user. One conditional update
   * on `webCallsUsed < limit`, so parallel tool calls can't exceed the cap.
   * Returns false when the cap is reached (or the user has no free usage).
   */
  async consumeWebCall(userId: string): Promise<boolean> {
    const taken = await db
      .update(freeUsageTable)
      .set({
        webCallsUsed: sql`${freeUsageTable.webCallsUsed} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(freeUsageTable.userId, userId),
          lt(freeUsageTable.webCallsUsed, FREE_WEB_CALL_LIMIT),
        ),
      )
      .returning({ webCallsUsed: freeUsageTable.webCallsUsed });
    return taken.length > 0;
  }

  /** Gives back a prompt taken for a run that failed before any output. */
  async refundPrompt(userId: string): Promise<void> {
    await db
      .update(freeUsageTable)
      .set({
        promptsUsed: sql`${freeUsageTable.promptsUsed} - 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(freeUsageTable.userId, userId),
          gt(freeUsageTable.promptsUsed, 0),
        ),
      );
  }

  /**
   * What the model picker shows: whether the free model is offered (only to
   * users with no stored key) and how many free prompts are left.
   */
  async getStatus(userId: string): Promise<FreeAllowanceStatus> {
    const [hasKey, usage] = await Promise.all([
      aiKeyService.hasAnyKey(userId),
      db.query.freeUsageTable.findFirst({
        where: eq(freeUsageTable.userId, userId),
        columns: { promptsUsed: true },
      }),
    ]);
    const promptsUsed = usage?.promptsUsed ?? 0;
    return {
      offered: !hasKey,
      model: FREE_MODEL.id,
      promptLimit: FREE_PROMPT_LIMIT,
      promptsLeft: Math.max(0, FREE_PROMPT_LIMIT - promptsUsed),
    };
  }
}

/** The server's own key for the free model's provider (Groq). */
export function freeModelApiKey(): string {
  if (FREE_MODEL.provider !== "groq") {
    throw new Error(
      `No server key for free model provider ${FREE_MODEL.provider}`,
    );
  }
  return env.GROQ_API_KEY;
}

export const freeAllowanceService = new FreeAllowanceService();
