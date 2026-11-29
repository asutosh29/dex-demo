import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import { threadService } from "~/services/thread.service";

const threadRecord = z.object({
  id: z.string(),
  title: z.string().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
  resourceId: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional().nullable(),
});

export const threadRouter = router({
  create: protectedProcedure
    .input(
      z
        .object({
          // TODO: Shift to auto title generation using a smaller model on the server
          // instead of relying on the client to provide the title.
          title: z.string().optional(),
        })
        .optional(),
    )
    .output(
      z.object({
        threadId: z.string(),
        title: z.string().optional(),
        createdAt: z.date(),
      }),
    )
    .mutation(({ ctx, input }) =>
      threadService.create(ctx.user.id, input?.title),
    ),

  list: protectedProcedure
    .input(
      z.object({
        page: z.number().default(0),
        perPage: z.number().default(20),
      }),
    )
    .output(
      z.object({
        threads: z.array(threadRecord),
        total: z.number(),
        page: z.number(),
        perPage: z.union([z.number(), z.boolean()]),
        hasMore: z.boolean(),
      }),
    )
    .query(({ ctx, input }) =>
      threadService.list(ctx.user.id, input.page, input.perPage),
    ),

  getHistory: protectedProcedure
    .input(z.object({ threadId: z.string() }))
    .query(({ ctx, input }) =>
      threadService.getHistory(ctx.user.id, input.threadId),
    ),

  rename: protectedProcedure
    .input(
      z.object({
        threadId: z.string(),
        title: z.string().min(1),
      }),
    )
    .output(threadRecord)
    .mutation(({ ctx, input }) =>
      threadService.rename(ctx.user.id, input.threadId, input.title),
    ),

  delete: protectedProcedure
    .input(z.object({ threadId: z.string() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(({ ctx, input }) =>
      threadService.delete(ctx.user.id, input.threadId),
    ),
});
