CREATE TABLE "entitlement_grants" (
	"active" boolean DEFAULT true NOT NULL,
	"admin_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_id" text NOT NULL,
	"expires_at" timestamp with time zone,
	"id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "entitlement_history" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_id" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"snapshot" jsonb NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlement_snapshots" (
	"access_state" text NOT NULL,
	"billing_warning" boolean DEFAULT false NOT NULL,
	"customer_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone,
	"has_premium_access" boolean DEFAULT false NOT NULL,
	"identifier" text NOT NULL,
	"is_stale" boolean DEFAULT false NOT NULL,
	"product_identifier" text,
	"source" text NOT NULL,
	"verified_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revenuecat_aliases" (
	"alias" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revenuecat_customers" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revenuecat_webhook_events" (
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"customer_id" text,
	"event_id" text PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"last_error_code" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "revenuecat_customers" ADD CONSTRAINT "revenuecat_customers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entitlement_history_customer_created_idx" ON "entitlement_history" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "revenuecat_customers_customer_unique" ON "revenuecat_customers" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "revenuecat_customers_user_unique" ON "revenuecat_customers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "revenuecat_webhook_pending_idx" ON "revenuecat_webhook_events" USING btree ("state","next_attempt_at");