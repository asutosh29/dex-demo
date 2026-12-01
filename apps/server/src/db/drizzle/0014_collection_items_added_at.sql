ALTER TABLE "collection_items" ADD COLUMN "added_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
-- Existing links have no recorded add time; the item's creation time is the closest.
UPDATE "collection_items" SET "added_at" = "items"."created_at" FROM "items" WHERE "items"."id" = "collection_items"."item_id";
