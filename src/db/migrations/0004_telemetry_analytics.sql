CREATE TABLE "analytics_worker_state" (
	"failure_count" integer DEFAULT 0 NOT NULL,
	"key" text PRIMARY KEY NOT NULL,
	"last_completed_at" timestamp with time zone,
	"last_error_code" text,
	"lease_expires_at" timestamp with time zone,
	"lease_owner" text,
	"watermark_date" text
);
--> statement-breakpoint
CREATE TABLE "daily_analytics" (
	"date" text NOT NULL,
	"group" text NOT NULL,
	"metrics" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_analytics_date_group_pk" PRIMARY KEY("date","group")
);
--> statement-breakpoint
CREATE TABLE "telemetry_events" (
	"context" text,
	"event_id" uuid PRIMARY KEY NOT NULL,
	"event_name" text NOT NULL,
	"installation_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"properties" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "telemetry_installation_links" (
	"installation_id" uuid NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "telemetry_installation_links_installation_id_user_id_pk" PRIMARY KEY("installation_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "telemetry_events" ADD CONSTRAINT "telemetry_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_installation_links" ADD CONSTRAINT "telemetry_installation_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telemetry_events_occurred_idx" ON "telemetry_events" USING btree ("event_name","occurred_at");--> statement-breakpoint
CREATE INDEX "telemetry_events_installation_idx" ON "telemetry_events" USING btree ("installation_id","occurred_at");