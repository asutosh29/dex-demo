CREATE TABLE "free_usage" (
	"user_id" text PRIMARY KEY NOT NULL,
	"prompts_used" integer DEFAULT 0 NOT NULL,
	"web_calls_used" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "free_usage" ADD CONSTRAINT "free_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;