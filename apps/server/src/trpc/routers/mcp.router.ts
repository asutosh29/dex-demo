import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import {
  listUserMcpConnections,
  revokeUserMcpConnection,
} from "~/mcp/workos-grant-store";

export const mcpRouter = router({
  listConnections: protectedProcedure.query(async ({ ctx }) => {
    return await listUserMcpConnections(ctx.user.id);
  }),

  revokeConnection: protectedProcedure
    .input(z.object({ grantId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const revoked = await revokeUserMcpConnection(ctx.user.id, input.grantId);
      if (!revoked) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Connection not found",
        });
      }
      return { success: true as const };
    }),
});
