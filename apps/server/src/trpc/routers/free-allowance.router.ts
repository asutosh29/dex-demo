import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import { freeAllowanceService } from "~/services/free-allowance.service";

export const freeAllowanceRouter = router({
  /**
   * Whether the free model is offered to the user (only with no stored key),
   * which model it is, and how many of their lifetime free prompts are left.
   */
  status: protectedProcedure
    .output(
      z.object({
        offered: z.boolean(),
        model: z.string(),
        promptLimit: z.number(),
        promptsLeft: z.number(),
      }),
    )
    .query(({ ctx }) => freeAllowanceService.getStatus(ctx.user.id)),
});
