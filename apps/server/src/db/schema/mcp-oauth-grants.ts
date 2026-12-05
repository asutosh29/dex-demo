import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { user } from "./auth-schema";
import { collectionsTable } from "./collection-schema";
import { timestamps } from "./helpers/timestamp-schema";

/** OAuth MCP grants chosen on `/connect/mcp` (referenced by JWT claim `v3|<id>`). */
export const mcpOauthGrants = pgTable(
  "mcp_oauth_grants",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull(),
    /** WorkOS `sid`; set on first verified access token. */
    consentId: text("consent_id"),
    allowRootCreate: boolean("allow_root_create").notNull().default(false),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("idx_mcp_oauth_grants_consent").on(
      table.userId,
      table.issuer,
      table.consentId,
    ),
  ],
);

export const mcpOauthGrantCollections = pgTable(
  "mcp_oauth_grant_collections",
  {
    grantId: text("grant_id")
      .notNull()
      .references(() => mcpOauthGrants.id, { onDelete: "cascade" }),
    collectionId: text("collection_id")
      .notNull()
      .references(() => collectionsTable.id, { onDelete: "cascade" }),
    /** Canonical MCP scope ids, e.g. `items:read`. */
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.grantId, table.collectionId] }),
    index("idx_mcp_oauth_grant_collections_grant").on(table.grantId),
  ],
);

export const mcpConnectHandoffs = pgTable("mcp_connect_handoffs", {
  id: text("id").primaryKey(),
  externalAuthId: text("external_auth_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  completing: boolean("completing").notNull().default(false),
});

export const mcpOauthGrantsRelations = relations(
  mcpOauthGrants,
  ({ many }) => ({
    collections: many(mcpOauthGrantCollections),
  }),
);

export const mcpOauthGrantCollectionsRelations = relations(
  mcpOauthGrantCollections,
  ({ one }) => ({
    grant: one(mcpOauthGrants, {
      fields: [mcpOauthGrantCollections.grantId],
      references: [mcpOauthGrants.id],
    }),
    collection: one(collectionsTable, {
      fields: [mcpOauthGrantCollections.collectionId],
      references: [collectionsTable.id],
    }),
  }),
);
