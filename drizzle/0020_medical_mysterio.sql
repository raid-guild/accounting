CREATE TABLE "hat_steward_role_safes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hat_id" text NOT NULL,
	"hat_pretty_id" text NOT NULL,
	"hat_label" text NOT NULL,
	"safe_address" text NOT NULL,
	"chain_id" integer DEFAULT 100 NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "hat_steward_role_safes_hat_id_unique" ON "hat_steward_role_safes" USING btree ("hat_id");--> statement-breakpoint
CREATE INDEX "hat_steward_role_safes_safe_idx" ON "hat_steward_role_safes" USING btree ("chain_id",lower("safe_address"));--> statement-breakpoint
CREATE INDEX "hat_steward_role_safes_archived_at_idx" ON "hat_steward_role_safes" USING btree ("archived_at");