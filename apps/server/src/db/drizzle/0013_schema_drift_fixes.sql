-- Bring databases in line with the schema where earlier migrations drifted from it.

-- 0000 created these columns with 86400000 / 10; auth-schema.ts has since moved to 60 / 100
-- without a migration.
ALTER TABLE "apikey" ALTER COLUMN "rate_limit_time_window" SET DEFAULT 60;--> statement-breakpoint
ALTER TABLE "apikey" ALTER COLUMN "rate_limit_max" SET DEFAULT 100;--> statement-breakpoint

-- 0008 dropped and re-added items.search_vector, which dropped this GIN index with it
-- and never recreated it. item-schema.ts and the snapshots still expect it.
CREATE INDEX IF NOT EXISTS "items_search_idx" ON "items" USING gin ("search_vector");
