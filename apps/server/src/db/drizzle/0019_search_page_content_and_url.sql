ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "page_content" text;--> statement-breakpoint

-- Update search_vector trigger to index title + tags (A), tldr + tokenized url (B), and page_content (C)
CREATE OR REPLACE FUNCTION update_items_search_vector()
RETURNS TRIGGER AS $$
DECLARE
  url_tokens text;
BEGIN
  url_tokens := regexp_replace(
    regexp_replace(coalesce(NEW.url, ''), '^https?://(www\.)?', '', 'i'),
    '[^a-zA-Z0-9]+',
    ' ',
    'g'
  );

  NEW.search_vector :=
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(array_to_string(NEW.tags, ' '), '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.tldr, '')), 'B') ||
    setweight(to_tsvector('english', url_tokens), 'B') ||
    setweight(to_tsvector('english', left(coalesce(NEW.page_content, ''), 15000)), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql IMMUTABLE;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "items_search_idx" ON "items" USING gin ("search_vector");--> statement-breakpoint

-- Backfill existing rows with the updated search_vector
UPDATE items SET updated_at = updated_at;
