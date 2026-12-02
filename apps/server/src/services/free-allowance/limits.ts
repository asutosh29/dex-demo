import { env } from "~/lib/env";

/** Server-funded web-tool calls (search and fetch combined) per user, lifetime. */
export const FREE_WEB_CALL_LIMIT = 30;

/** Lifetime free prompts per user (FREE_PROMPT_LIMIT); null when unlimited. */
export function freePromptLimit(): number | null {
  return env.FREE_PROMPT_LIMIT;
}

/**
 * Whether `email` is in FREE_UNLIMITED_EMAILS: no free prompt or web-call
 * limits, and always offered the free model. Matched trimmed and lowercased.
 */
export function isFreeAdmin(email: string | null | undefined): boolean {
  return (
    !!email && env.FREE_UNLIMITED_EMAILS.includes(email.trim().toLowerCase())
  );
}
