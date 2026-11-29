import { initTRPC, TRPCError } from "@trpc/server";
import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { auth } from "~/lib/auth";
import { setLogUserId } from "~/lib/log-context";

export type Context = {
  session: typeof auth.$Infer.Session | null;
  user: (typeof auth.$Infer.Session)["user"] | undefined;
  headers: Headers;
};

export async function createContext(
  opts: FetchCreateContextFnOptions,
): Promise<Context> {
  const session = await auth.api.getSession({
    headers: opts.req.headers,
  });
  setLogUserId(session?.user.id);

  return {
    session,
    user: session?.user,
    headers: opts.req.headers,
  };
}

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const publicProcedure = t.procedure;

// Protected procedure that requires authentication
export const protectedProcedure = t.procedure.use(async (opts) => {
  const { ctx } = opts;

  if (!ctx.session || !ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be logged in to access this resource",
    });
  }

  return opts.next({
    ctx: {
      ...ctx,
      session: ctx.session,
      user: ctx.user,
    },
  });
});
