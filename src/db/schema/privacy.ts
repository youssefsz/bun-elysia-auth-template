import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const loginHistoryTable = pgTable("login_history", {
  accountReference: text("account_reference").notNull(),
  client: text("client"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  id: uuid("id").primaryKey(),
  ipHash: text("ip_hash"),
  outcome: text("outcome").notNull(),
  provider: text("provider").notNull(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
}, (table) => ({
  accountCreatedIndex: index("login_history_account_created_idx").on(table.accountReference, table.createdAt),
}));

export const accountDeletionCleanupJobsTable = pgTable("account_deletion_cleanup_jobs", {
  accountReference: text("account_reference").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  credential: text("credential"),
  id: uuid("id").primaryKey(),
  integrationKey: text("integration_key").notNull(),
  lastErrorCode: text("last_error_code"),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().default({}).notNull(),
  state: text("state").default("pending").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pendingIndex: index("account_deletion_cleanup_pending_idx").on(table.state, table.nextAttemptAt),
}));
