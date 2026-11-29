import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

// DO NOT use this flag in development/prod, had to use it for migrating db schema automatically to supabase in github workflow.
const skipValidation = process.env.SKIP_ENV_VALIDATION === "true";

/** Treats a blank `VAR=` as unset, so an optional var can be cleared in .env. */
const blankAsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema);

export const env = createEnv({
  skipValidation,
  server: {
    // db
    DB_URL: z.url(),
    OBSERVABILITY_DB_URL: z.url().optional(),

    BACKEND_URL: z.url(),
    FRONTEND_URL: z.url(),
    MASTRA_STUDIO_URL: blankAsUnset(z.url().optional()), /// mastra studio for testing agents.
    // Bearer token for Mastra's built-in API under /mastra/*. When unset, the
    // built-in routes are not registered.
    MASTRA_ADMIN_PASSWORD: blankAsUnset(z.string().min(32).optional()),
    // Mastra's dev mode; not allowed in production.
    MASTRA_DEV: z.string().optional(),

    // for digesting items
    YOUTUBE_API_KEY: z.string(),
    GROQ_API_KEY: z.string(),
    TAVILY_API_KEY: z.string(),

    // auth
    GOOGLE_CLIENT_ID: z.string(),
    GOOGLE_CLIENT_SECRET: z.string(),

    // AI provider keys BYOK
    AI_KEY_ENCRYPTION_SECRET: z
      .string()
      .regex(
        /^[0-9a-fA-F]{64}$/,
        "must be exactly 64 hexadecimal characters (32 bytes), e.g. generate with `openssl rand -hex 32`",
      ),

    // waitlist, only required if waitlist is enabled
    // NOTE: Zod's default primitives coercion should not be used for booleans, since every string gets coerced to true.
    WAITLIST_ENABLED: z.string().transform((s) => s !== "false" && s !== "0"),

    GMAIL_USER: z.string().optional(),
    GOOGLE_APP_PASSWORD: z.string().optional(),
    GRIST_API_KEY: z.string().optional(),
    GRIST_DOC_ID: z.string().optional(),
    GRIST_TABLE_ID: z.string().optional(),
    GRIST_AUTH_TOKEN: z.string().optional(),

    // Port, which defaults to 8787
    PORT: z.coerce.number().default(8787),

    // logging; LOG_LEVEL defaults to debug in development, info otherwise
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),
  },

  createFinalSchema: (shape) => {
    return z.object(shape).transform((env, ctx) => {
      if (env.NODE_ENV === "production" && env.MASTRA_DEV) {
        ctx.addIssue({
          code: "custom",
          message: "MASTRA_DEV must not be set when NODE_ENV is production",
        });
        return z.NEVER;
      }
      if (env.WAITLIST_ENABLED) {
        const requiredVars = [
          "GMAIL_USER",
          "GOOGLE_APP_PASSWORD",
          "GRIST_API_KEY",
          "GRIST_DOC_ID",
          "GRIST_TABLE_ID",
          "GRIST_AUTH_TOKEN",
        ] as const;
        if (!requiredVars.every((varName) => env[varName])) {
          ctx.addIssue({
            code: "custom",
            message: `WAITLIST_ENABLED is true, but one or more required environment variables are missing: ${requiredVars.join(", ")}`,
          });
          return z.NEVER;
        }
      }
      return {
        ...env,
        LOG_LEVEL:
          env.LOG_LEVEL ??
          (env.NODE_ENV === "development" ? "debug" : ("info" as const)),
      };
    });
  },

  runtimeEnv: process.env,
});
