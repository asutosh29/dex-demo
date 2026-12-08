import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { AI_PROVIDERS, OPENAI_COMPATIBLE } from "~/constants/models";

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

    // The server-funded free model. Defaults to Groq's GPT-OSS 20B on
    // GROQ_API_KEY; `openai-compatible` sends it to FREE_MODEL_ENDPOINT
    // (any Chat Completions server, e.g. TokenRouter or a local proxy).
    FREE_MODEL_PROVIDER: blankAsUnset(
      z.enum([...AI_PROVIDERS, OPENAI_COMPATIBLE]).default("groq"),
    ),
    FREE_MODEL_ENDPOINT: blankAsUnset(z.url().optional()),
    FREE_MODEL: blankAsUnset(z.string().default("openai/gpt-oss-20b")),
    FREE_MODEL_API_KEY: blankAsUnset(z.string().optional()),
    FREE_MODEL_NAME: blankAsUnset(z.string().optional()),
    // Lifetime free prompts per user: a positive whole number, or `unlimited`.
    FREE_PROMPT_LIMIT: blankAsUnset(
      z
        .union([z.literal("unlimited"), z.coerce.number().int().positive()])
        .default(3)
        .transform((v) => (v === "unlimited" ? null : v)),
    ),
    // Comma-separated emails with no free-tier limits (prompts or web calls)
    // who are always offered the free model. Matched trimmed and lowercased.
    FREE_UNLIMITED_EMAILS: z
      .string()
      .default("")
      .transform((s) =>
        s
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),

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

    // New-user onboarding. Sign-up seeds starter collections unless
    // SEED_NEW_USERS is false. DEX_USER_EMAIL names the account that owns the
    // shared "Dex Picks" collection and the template chats; without it, new
    // users get only the "Welcome to Dex" collection.
    SEED_NEW_USERS: z
      .string()
      .default("true")
      .transform((s) => s !== "false" && s !== "0"),
    DEX_USER_EMAIL: blankAsUnset(z.email().optional()),

    // Port, which defaults to 8787
    PORT: z.coerce.number().default(8787),

    // Local vector search / EmbeddingGemma configuration
    EMBEDDING_PROVIDER: blankAsUnset(
      z.enum(["local", "ollama", "disabled"]).default("local"),
    ),
    EMBEDDING_MODEL: blankAsUnset(
      z.string().default("onnx-community/embeddinggemma-300m-ONNX"),
    ),
    EMBEDDING_DTYPE: blankAsUnset(z.enum(["fp32", "q8", "q4"]).default("q8")),
    OLLAMA_BASE_URL: blankAsUnset(z.url().optional()),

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
      if (
        env.FREE_MODEL_PROVIDER === OPENAI_COMPATIBLE &&
        !env.FREE_MODEL_ENDPOINT
      ) {
        ctx.addIssue({
          code: "custom",
          message: `FREE_MODEL_ENDPOINT is required when FREE_MODEL_PROVIDER is ${OPENAI_COMPATIBLE}`,
        });
        return z.NEVER;
      }
      if (env.FREE_MODEL_PROVIDER !== "groq" && !env.FREE_MODEL_API_KEY) {
        ctx.addIssue({
          code: "custom",
          message: `FREE_MODEL_API_KEY is required when FREE_MODEL_PROVIDER is ${env.FREE_MODEL_PROVIDER}`,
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
