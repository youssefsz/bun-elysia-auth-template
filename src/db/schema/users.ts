import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  check,
} from "drizzle-orm/pg-core";

export const usersTable = pgTable(
  "users",
  {
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    accountStatus: text("account_status").default("active").notNull(),
    blockedAt: timestamp("blocked_at", { precision: 3, withTimezone: true }),
    blockedBy: text("blocked_by"),
    blockedUntil: timestamp("blocked_until", { precision: 3, withTimezone: true }),
    blockReason: text("block_reason"),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    lastSeenAt: timestamp("last_seen_at", { precision: 3, withTimezone: true }),
    sessionVersion: integer("session_version").default(1).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    accountStatusValue: check(
      "users_account_status_value",
      sql`${table.accountStatus} in ('active', 'blocked')`,
    ),
    emailIndex: uniqueIndex("users_email_unique").on(table.email),
  }),
);
