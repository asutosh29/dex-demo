import {
  customType,
  index,
  pgTable,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { collectionItemsTable } from "./junctions/collection-items-schema";
import { timestamps } from "./helpers/timestamp-schema";
import { user } from "./auth-schema";
import { itemTypeEnum } from "./helpers/enums-schema";

// Custom tsvector type for Drizzle
export const tsvector = customType<{
  data: string;
}>({
  dataType() {
    return "tsvector";
  },
});

export const itemsTable = pgTable(
  "items",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    type: itemTypeEnum().default("link").notNull(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    tldr: text("tldr").notNull(),
    pageContent: text("page_content"),
    tags: text("tags").array().default([]).notNull(),
    favicon: text("favicon"),
    image: text("image"),
    searchVector: tsvector("search_vector"), // normal tsvector here, had to directly edit the migration file for adding a trigger to account for tags
    textEmbedding: real("text_embedding").array(),
    imageEmbedding: real("image_embedding").array(),
    embeddingModel: text("embedding_model"),
    embeddingUpdatedAt: timestamp("embedding_updated_at"),
    creatorId: text("creator_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    ...timestamps,
  },
  (table) => [
    index("items_search_idx").using("gin", table.searchVector),
    index("idx_items_creator_id").on(table.creatorId),
  ],
);

export const itemsRelations = relations(itemsTable, ({ many, one }) => ({
  collections: many(collectionItemsTable),
  creator: one(user, {
    fields: [itemsTable.creatorId],
    references: [user.id],
  }),
}));
