import { pgTable, text, timestamp, pgEnum, unique } from "drizzle-orm/pg-core";
import { AI_PROVIDERS } from "~/constants/models";
import { user } from "./auth-schema";

export const aiProviderEnum = pgEnum("ai_provider_enum", AI_PROVIDERS);

export const aiProviderKeysTable = pgTable(
  "ai_provider_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: aiProviderEnum("provider").notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    label: text("label"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => {
    return {
      userProviderUnique: unique("user_provider_unique").on(
        table.userId,
        table.provider,
      ),
    };
  },
);
