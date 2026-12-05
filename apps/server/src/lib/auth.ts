import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "~/db/client";
import * as schema from "~/db/schema";
import { trustedOrigins } from "~/lib/constants";
import { createAuthMiddleware, getOAuthState } from "better-auth/api";
import {
  getWorkosMcpPilot,
  workosConnectCallbackMatches,
} from "./workos-mcp-pilot";
import { addUserToGristWaitlist } from "~/services/utils/waitlist/grist";
import { sendWaitlistConfirmationEmail } from "~/services/utils/waitlist/mailer";
import { env } from "./env";
import { logger } from "./logger";
import { seedNewUser } from "~/services/onboarding/seed.service";
import { apiKey } from "@better-auth/api-key";
import { testUtils } from "better-auth/plugins";

/**
 * Plugins that exist only for automated tests. `testUtils` exposes privileged
 * helpers (create users, mint sessions) on `auth.$context`, so it is wired in
 * only when NODE_ENV is exactly "test" (set by Vitest), never in dev or prod.
 */
export function testOnlyPlugins(
  nodeEnv: string | undefined,
): ReturnType<typeof testUtils>[] {
  return nodeEnv === "test" ? [testUtils()] : [];
}

export const auth = betterAuth({
  baseURL: env.BACKEND_URL || "http://localhost:8787",
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  trustedOrigins,
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  plugins: [
    apiKey({
      rateLimit: {
        enabled: true,
        timeWindow: 60,
        maxRequests: 100,
      },
    }),
    // NODE_ENV is set by the runtime/test runner, not app config.
    // eslint-disable-next-line no-restricted-properties
    ...testOnlyPlugins(process.env.NODE_ENV),
  ],

  user: {
    additionalFields: {
      status: {
        type: "string",
        required: true,
        // With the waitlist off, new users get access immediately
        defaultValue: env.WAITLIST_ENABLED ? "waitlist" : "active",
        input: false, // Users can't set their own status
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // Starter collections and chat. A failed seed must not fail the
          // sign-up: the account just starts empty.
          if (env.SEED_NEW_USERS) {
            await seedNewUser(user.id).catch((err: unknown) =>
              logger.error({ err, userId: user.id }, "new-user seed failed"),
            );
          }
          // Add user to Grist waitlist
          if (env.WAITLIST_ENABLED) {
            await addUserToGristWaitlist(user);
            await sendWaitlistConfirmationEmail(user.name, user.email);
          }
        },
      },
    },
  },

  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (!env.WAITLIST_ENABLED) return;

      if (ctx.path.startsWith("/callback/")) {
        const newSession = ctx.context.newSession;
        if (newSession?.user) {
          const status = newSession.user.status;
          const firstName = newSession.user.name.split(" ")[0];
          // Redirect based on user status using enum values
          switch (status) {
            case "active":
              if (
                getWorkosMcpPilot() &&
                workosConnectCallbackMatches(
                  (await getOAuthState())?.callbackURL ?? "",
                )
              )
                return;
              throw ctx.redirect(`${env.FRONTEND_URL}/dashboard`);
            case "waitlist":
              throw ctx.redirect(
                `${env.FRONTEND_URL}/?status=waitlist&name=${encodeURIComponent(firstName)}&email=${encodeURIComponent(newSession.user.email)}`,
              );
            case "suspended":
              throw ctx.redirect(`${env.FRONTEND_URL}/?status=${status}`);
          }
        }
      }
    }),
  },
});
