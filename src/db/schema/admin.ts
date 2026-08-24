import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const adminAccountsTable = pgTable("admin_accounts", {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  failedLoginCount: integer("failed_login_count").default(0).notNull(),
  forcePasswordChange: boolean("force_password_change").default(true).notNull(),
  id: uuid("id").primaryKey(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  passwordHash: text("password_hash").notNull(),
  roleVersion: integer("role_version").default(1).notNull(),
  sessionVersion: integer("session_version").default(1).notNull(),
  status: text("status").default("active").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  username: text("username").notNull(),
}, (table) => ({ usernameUnique: uniqueIndex("admin_accounts_username_unique").on(table.username) }));

export const adminRolesTable = pgTable("admin_roles", {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  id: uuid("id").primaryKey(),
  immutable: boolean("immutable").default(false).notNull(),
  name: text("name").notNull(),
  permissions: jsonb("permissions").$type<string[]>().default([]).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ nameUnique: uniqueIndex("admin_roles_name_unique").on(table.name) }));

export const adminAccountRolesTable = pgTable("admin_account_roles", {
  adminId: uuid("admin_id").notNull().references(() => adminAccountsTable.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => adminRolesTable.id, { onDelete: "restrict" }),
}, (table) => ({ pk: primaryKey({ columns: [table.adminId, table.roleId] }) }));

export const adminSessionsTable = pgTable("admin_sessions", {
  absoluteExpiresAt: timestamp("absolute_expires_at", { withTimezone: true }).notNull(),
  adminId: uuid("admin_id").notNull().references(() => adminAccountsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  id: uuid("id").primaryKey(),
  idleExpiresAt: timestamp("idle_expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  roleVersion: integer("role_version").notNull(),
  sessionVersion: integer("session_version").notNull(),
  tokenHash: text("token_hash").notNull(),
}, (table) => ({ tokenUnique: uniqueIndex("admin_sessions_token_hash_unique").on(table.tokenHash) }));

export const adminAuditEventsTable = pgTable("admin_audit_events", {
  action: text("action").notNull(),
  actorAdminId: uuid("actor_admin_id").references(() => adminAccountsTable.id, { onDelete: "set null" }),
  changes: jsonb("changes").$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  id: uuid("id").primaryKey(),
  idempotencyKey: text("idempotency_key"),
  reason: text("reason").notNull(),
  targetId: text("target_id"),
  targetType: text("target_type").notNull(),
}, (table) => ({ createdIndex: index("admin_audit_created_idx").on(table.createdAt) }));

export const adminIdempotencyKeysTable = pgTable("admin_idempotency_keys", {
  adminId: uuid("admin_id").notNull().references(() => adminAccountsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  key: text("key").notNull(),
  requestHash: text("request_hash").notNull(),
  response: jsonb("response").$type<Record<string, unknown>>().notNull(),
}, (table) => ({ pk: primaryKey({ columns: [table.adminId, table.key] }) }));

export const deletionReceiptsTable = pgTable("deletion_receipts", {
  accountReference: text("account_reference").primaryKey(),
  cleanupIntegrations: jsonb("cleanup_integrations").$type<string[]>().default([]).notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
});
