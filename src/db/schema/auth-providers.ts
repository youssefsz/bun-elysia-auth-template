import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const authProvidersTable = pgTable(
  "auth_providers",
  {
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    encryptedRefreshToken: text("encrypted_refresh_token"),
    id: uuid("id").primaryKey(),
    provider: text("provider").notNull(),
    providerClientId: text("provider_client_id"),
    providerUserId: text("provider_user_id").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
  },
  (table) => ({
    providerIdentityIndex: uniqueIndex("auth_providers_identity_unique").on(
      table.provider,
      table.providerUserId,
    ),
  }),
);
