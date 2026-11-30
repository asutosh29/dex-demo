import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

/**
 * Lifetime use of the server-funded free model by a keyless user. A row is
 * created by the user's first free prompt; counts only ever change through
 * single conditional updates, so parallel requests can't overspend.
 */
export const freeUsageTable = pgTable("free_usage", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  promptsUsed: integer("prompts_used").notNull().default(0),
  webCallsUsed: integer("web_calls_used").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
