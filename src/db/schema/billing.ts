import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const revenueCatCustomersTable = pgTable("revenuecat_customers", {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  customerId: text("customer_id").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
}, (table) => ({
  customerUnique: uniqueIndex("revenuecat_customers_customer_unique").on(table.customerId),
  userUnique: uniqueIndex("revenuecat_customers_user_unique").on(table.userId),
}));

export const entitlementSnapshotsTable = pgTable("entitlement_snapshots", {
  accessState: text("access_state").notNull(),
  billingWarning: boolean("billing_warning").default(false).notNull(),
  customerId: text("customer_id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  hasPremiumAccess: boolean("has_premium_access").default(false).notNull(),
  identifier: text("identifier").notNull(),
  isStale: boolean("is_stale").default(false).notNull(),
  productIdentifier: text("product_identifier"),
  source: text("source").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull(),
});

export const entitlementHistoryTable = pgTable("entitlement_history", {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  customerId: text("customer_id").notNull(),
  id: uuid("id").primaryKey(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  source: text("source").notNull(),
}, (table) => ({ customerCreatedIndex: index("entitlement_history_customer_created_idx").on(table.customerId, table.createdAt) }));

export const entitlementGrantsTable = pgTable("entitlement_grants", {
  active: boolean("active").default(true).notNull(),
  adminId: uuid("admin_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  customerId: text("customer_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  id: uuid("id").primaryKey(),
  reason: text("reason").notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const revenueCatAliasesTable = pgTable("revenuecat_aliases", {
  alias: text("alias").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  customerId: text("customer_id").notNull(),
});

export const revenueCatWebhookEventsTable = pgTable("revenuecat_webhook_events", {
  attempts: integer("attempts").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  customerId: text("customer_id"),
  eventId: text("event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  lastErrorCode: text("last_error_code"),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  state: text("state").default("pending").notNull(),
}, (table) => ({ pendingIndex: index("revenuecat_webhook_pending_idx").on(table.state, table.nextAttemptAt) }));
