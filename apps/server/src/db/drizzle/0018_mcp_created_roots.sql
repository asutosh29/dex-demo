CREATE TABLE "mcp_created_roots" (
	"collection_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"issuer" text NOT NULL,
	"consent_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mcp_created_roots" ADD CONSTRAINT "mcp_created_roots_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_created_roots" ADD CONSTRAINT "mcp_created_roots_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_mcp_created_roots_consent" ON "mcp_created_roots" USING btree ("user_id","issuer","consent_id");