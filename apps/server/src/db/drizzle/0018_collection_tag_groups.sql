ALTER TABLE "collections" ADD COLUMN IF NOT EXISTS "tag_groups" jsonb DEFAULT '[]'::jsonb NOT NULL;
