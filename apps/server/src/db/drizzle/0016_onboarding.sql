ALTER TABLE "user" ADD COLUMN "tour_done_at" timestamp;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "checklist_hidden_at" timestamp;--> statement-breakpoint
-- Accounts from before onboarding skip it: only new sign-ups see the tour and checklist.
UPDATE "user" SET "tour_done_at" = now(), "checklist_hidden_at" = now();
