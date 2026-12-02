import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import { freeAllowanceService } from "~/services/free-allowance.service";

export const freeAllowanceRouter = router({
  /**
   * Whether the free model is offered to the user (with no stored key, or
   * always for FREE_UNLIMITED_EMAILS), which model it is, and how many of
   * their lifetime free prompts are left (null when unlimited).
   */
  status: protectedProcedure
    .output(
      z.object({
        offered: z.boolean(),
        model: z.string(),
        modelName: z.string(),
        modelId: z.string(),
        promptLimit: z.number().nullable(),
        promptsLeft: z.number().nullable(),
      }),
    )
    .query(({ ctx }) =>
      freeAllowanceService.getStatus(ctx.user.id, ctx.user.email),
    ),
});
