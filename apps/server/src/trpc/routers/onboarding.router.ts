import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import {
  CHECKLIST_TASKS,
  finishTour,
  getOnboarding,
  setChecklistHidden,
  setTaskTicked,
} from "~/services/onboarding/onboarding.service";

export const onboardingRouter = router({
  /** The tour and checklist state, and which checklist tasks are done. */
  get: protectedProcedure.query(({ ctx }) => getOnboarding(ctx.user.id)),

  /** The tour was finished or closed; it doesn't start again. */
  finishTour: protectedProcedure.mutation(({ ctx }) => finishTour(ctx.user.id)),

  /** Hide the getting-started checklist, or bring it back. */
  setChecklistHidden: protectedProcedure
    .input(z.object({ hidden: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setChecklistHidden(ctx.user.id, input.hidden),
    ),

  /** Tick a checklist task off by hand, or untick it. */
  setTaskTicked: protectedProcedure
    .input(z.object({ task: z.enum(CHECKLIST_TASKS), ticked: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setTaskTicked(ctx.user.id, input.task, input.ticked),
    ),
});
