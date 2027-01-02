CREATE TABLE "mcp_oauth_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"issuer" text NOT NULL,
	"consent_id" text,
	"allow_root_create" boolean DEFAULT false NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_oauth_grant_collections" (
	"grant_id" text NOT NULL,
	"collection_id" text NOT NULL,
	"scopes" text[] NOT NULL,
	CONSTRAINT "mcp_oauth_grant_collections_grant_id_collection_id_pk" PRIMARY KEY("grant_id","collection_id")
);
--> statement-breakpoint
CREATE TABLE "mcp_connect_handoffs" (
	"id" text PRIMARY KEY NOT NULL,
	"external_auth_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completing" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mcp_oauth_grants" ADD CONSTRAINT "mcp_oauth_grants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_oauth_grant_collections" ADD CONSTRAINT "mcp_oauth_grant_collections_grant_id_mcp_oauth_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."mcp_oauth_grants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_oauth_grant_collections" ADD CONSTRAINT "mcp_oauth_grant_collections_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_mcp_oauth_grants_consent" ON "mcp_oauth_grants" USING btree ("user_id","issuer","consent_id");--> statement-breakpoint
CREATE INDEX "idx_mcp_oauth_grant_collections_grant" ON "mcp_oauth_grant_collections" USING btree ("grant_id");--> statement-breakpoint
DROP TABLE "mcp_created_roots";