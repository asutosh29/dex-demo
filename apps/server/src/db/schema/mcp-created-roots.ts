import { index, pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { collectionsTable } from "./collection-schema";

/** Root collections created under a particular OAuth consent. */
export const mcpCreatedRoots = pgTable(
  "mcp_created_roots",
  {
    collectionId: text("collection_id")
      .primaryKey()
      .references(() => collectionsTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull(),
    consentId: text("consent_id").notNull(),
  },
  (table) => [
    index("idx_mcp_created_roots_consent").on(
      table.userId,
      table.issuer,
      table.consentId,
    ),
  ],
);
