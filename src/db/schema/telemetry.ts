import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const telemetryEventsTable = pgTable("telemetry_events", {
  context: text("context"),
  eventId: uuid("event_id").primaryKey(),
  eventName: text("event_name").notNull(),
  installationId: uuid("installation_id").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  properties: jsonb("properties").$type<Record<string, string | number | boolean | null>>().default({}).notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
}, (table) => ({
  occurredIndex: index("telemetry_events_occurred_idx").on(table.eventName, table.occurredAt),
  installationIndex: index("telemetry_events_installation_idx").on(table.installationId, table.occurredAt),
}));

export const telemetryInstallationLinksTable = pgTable("telemetry_installation_links", {
  installationId: uuid("installation_id").notNull(),
  linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
}, (table) => ({ pk: primaryKey({ columns: [table.installationId, table.userId] }) }));

export const dailyAnalyticsTable = pgTable("daily_analytics", {
  date: text("date").notNull(),
  group: text("group").notNull(),
  metrics: jsonb("metrics").$type<Record<string, number | null>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ pk: primaryKey({ columns: [table.date, table.group] }) }));

export const analyticsWorkerStateTable = pgTable("analytics_worker_state", {
  failureCount: integer("failure_count").default(0).notNull(),
  key: text("key").primaryKey(),
  lastCompletedAt: timestamp("last_completed_at", { withTimezone: true }),
  lastErrorCode: text("last_error_code"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  leaseOwner: text("lease_owner"),
  watermarkDate: text("watermark_date"),
});
