import { initTRPC } from "@trpc/server";
import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { auth } from "~/lib/auth";
import { setLogUserId } from "~/lib/log-context";
import { unauthorized } from "~/services/errors";
import { formatError, toTRPCError } from "./errors";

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

const t = initTRPC.context<Context>().create({ errorFormatter: formatError });

/** Maps domain errors thrown anywhere below it to their kind's tRPC code. */
const domainErrors = t.middleware(async ({ next }) => {
  const result = await next();
  if (!result.ok) throw toTRPCError(result.error);
  return result;
});

export const router = t.router;
export const publicProcedure = t.procedure.use(domainErrors);

// Protected procedure that requires authentication
export const protectedProcedure = publicProcedure.use(async (opts) => {
  const { ctx } = opts;

  if (!ctx.session || !ctx.user) throw unauthorized();

  return opts.next({
    ctx: {
      ...ctx,
      session: ctx.session,
      user: ctx.user,
    },
  });
});
