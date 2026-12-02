import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { freeUsageTable } from "~/db/schema";
import { aiKeyService } from "~/services/ai-key.service";
import { freeAllowanceExhausted } from "~/services/free-allowance/errors";
import { freeModel } from "~/services/free-allowance/free-model";
import {
  FREE_WEB_CALL_LIMIT,
  freePromptLimit,
  isFreeAdmin,
} from "~/services/free-allowance/limits";

/** What the model picker shows about the free allowance. */
export type FreeAllowanceStatus = {
  /**
   * Whether the free model is offered: to users with no stored key, and
   * always to FREE_UNLIMITED_EMAILS.
   */
  offered: boolean;
  /** The free model's request ID (`free/<model>`). */
  model: string;
  /** The free model's display name and upstream model ID. */
  modelName: string;
  modelId: string;
  /** Null when the user's free prompts are unlimited. */
  promptLimit: number | null;
  promptsLeft: number | null;
};

export class FreeAllowanceService {
  /**
   * Takes one free prompt for the user, or throws FREE_ALLOWANCE_EXHAUSTED.
   * One conditional upsert: the first prompt creates the row, later ones
   * increment it only while under the limit, so parallel requests can't
   * take more than the limit between them.
   *
   * Unlimited prompts (FREE_PROMPT_LIMIT=unlimited, or a FREE_UNLIMITED_EMAILS
   * user) are not counted, but the row is still created so web calls can be.
   * Returns whether a prompt was taken, i.e. whether a refund applies.
   */
  async consumePrompt(userId: string, email?: string | null): Promise<boolean> {
    const limit = freePromptLimit();
    if (limit === null || isFreeAdmin(email)) {
      await db
        .insert(freeUsageTable)
        .values({ userId, promptsUsed: 0 })
        .onConflictDoNothing({ target: freeUsageTable.userId });
      return false;
    }
    const taken = await db
      .insert(freeUsageTable)
      .values({ userId, promptsUsed: 1 })
      .onConflictDoUpdate({
        target: freeUsageTable.userId,
        set: {
          promptsUsed: sql`${freeUsageTable.promptsUsed} + 1`,
          updatedAt: new Date(),
        },
        setWhere: lt(freeUsageTable.promptsUsed, limit),
      })
      .returning({ promptsUsed: freeUsageTable.promptsUsed });
    if (!taken.length) throw freeAllowanceExhausted();
    return true;
  }

  /**
   * Takes one server-funded web call for the user. One conditional update
   * on `webCallsUsed < limit`, so parallel tool calls can't exceed the cap.
   * Returns false when the cap is reached (or the user has no free usage).
   * FREE_UNLIMITED_EMAILS users are never capped or counted.
   */
  async consumeWebCall(
    userId: string,
    email?: string | null,
  ): Promise<boolean> {
    if (isFreeAdmin(email)) return true;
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
   * What the model picker shows: whether the free model is offered, which
   * model it is, and how many free prompts are left (null when unlimited).
   */
  async getStatus(
    userId: string,
    email?: string | null,
  ): Promise<FreeAllowanceStatus> {
    const admin = isFreeAdmin(email);
    const limit = admin ? null : freePromptLimit();
    const [hasKey, usage] = await Promise.all([
      aiKeyService.hasAnyKey(userId),
      db.query.freeUsageTable.findFirst({
        where: eq(freeUsageTable.userId, userId),
        columns: { promptsUsed: true },
      }),
    ]);
    const promptsUsed = usage?.promptsUsed ?? 0;
    return {
      offered: admin || !hasKey,
      model: freeModel.id,
      modelName: freeModel.name,
      modelId: freeModel.modelId,
      promptLimit: limit,
      promptsLeft: limit === null ? null : Math.max(0, limit - promptsUsed),
    };
  }
}

export const freeAllowanceService = new FreeAllowanceService();
