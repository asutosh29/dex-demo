ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "text_embedding" real[];--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "embedding_model" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "embedding_updated_at" timestamp;
