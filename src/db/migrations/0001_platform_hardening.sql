CREATE TABLE "account_deletion_cleanup_jobs" (
	"account_reference" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"credential" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"integration_key" text NOT NULL,
	"last_error_code" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "login_history" (
	"account_reference" text NOT NULL,
	"client" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"ip_hash" text,
	"outcome" text NOT NULL,
	"provider" text NOT NULL,
	"user_id" uuid
);
--> statement-breakpoint
ALTER TABLE "auth_providers" ADD COLUMN "encrypted_refresh_token" text;--> statement-breakpoint
ALTER TABLE "auth_providers" ADD COLUMN "provider_client_id" text;--> statement-breakpoint
ALTER TABLE "auth_providers" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked_by" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked_until" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "block_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_seen_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_deletion_cleanup_pending_idx" ON "account_deletion_cleanup_jobs" USING btree ("state","next_attempt_at");--> statement-breakpoint
CREATE INDEX "login_history_account_created_idx" ON "login_history" USING btree ("account_reference","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_account_status_value" CHECK ("users"."account_status" in ('active', 'blocked'));