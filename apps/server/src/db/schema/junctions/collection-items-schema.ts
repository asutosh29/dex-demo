import {
  pgTable,
  text,
  primaryKey,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { collectionsTable } from "../collection-schema";
import { itemsTable } from "../item-schema";

export const collectionItemsTable = pgTable(
  "collection_items",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collectionsTable.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => itemsTable.id, { onDelete: "cascade" }),
    /** When the item was put in this collection; orders the agent tools' item lists. */
    addedAt: timestamp().defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.itemId] }),
    // its 2 in one index kinda, indexes by collectionId and also gives a unique pair contraint,
    // i.e. no duplicate items in a collection
    uniqueIndex("uq_collection_item").on(table.collectionId, table.itemId),
  ],
);

export const collectionItemsRelations = relations(
  collectionItemsTable,
  ({ one }) => ({
    collection: one(collectionsTable, {
      fields: [collectionItemsTable.collectionId],
      references: [collectionsTable.id],
    }),
    item: one(itemsTable, {
      fields: [collectionItemsTable.itemId],
      references: [itemsTable.id],
    }),
  }),
);
