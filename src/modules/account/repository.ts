import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@/db/schema";
import { usersTable } from "@/db/schema";
import { createUuidV7 } from "@/core/ids";
import type { CreateUserInput, UpdateUserInput, User, UserRepository } from "./types";

type Database = PostgresJsDatabase<typeof schema>;

const mapUser = (row: typeof usersTable.$inferSelect): User => ({
  accountStatus: row.accountStatus as "active" | "blocked",
  blockedUntil: row.blockedUntil,
  createdAt: row.createdAt,
  email: row.email,
  emailVerified: row.emailVerified,
  id: row.id,
  name: row.name,
  sessionVersion: row.sessionVersion,
  updatedAt: row.updatedAt,
});

class DrizzleUserRepository implements UserRepository {
  constructor(private readonly db: Database) {}
  async create(input: CreateUserInput) {
    const [row] = await this.db.insert(usersTable).values({
      email: input.email,
      emailVerified: input.emailVerified,
      id: createUuidV7(),
      name: input.name,
      sessionVersion: input.sessionVersion ?? 1,
    }).returning();
    return mapUser(row);
  }
  async delete(id: string) { return (await this.db.delete(usersTable).where(eq(usersTable.id, id)).returning({ id: usersTable.id })).length > 0; }
  async findByEmail(email: string) { const row = await this.db.query.usersTable.findFirst({ where: eq(usersTable.email, email) }); return row ? mapUser(row) : null; }
  async findById(id: string) { const row = await this.db.query.usersTable.findFirst({ where: eq(usersTable.id, id) }); return row ? mapUser(row) : null; }
  async incrementSessionVersion(id: string) {
    const current = await this.findById(id);
    if (!current) return null;
    const [row] = await this.db.update(usersTable).set({ sessionVersion: current.sessionVersion + 1, updatedAt: new Date() }).where(eq(usersTable.id, id)).returning();
    return row ? mapUser(row) : null;
  }
  async recordSeen(id: string, seenAt: Date) { await this.db.update(usersTable).set({ lastSeenAt: seenAt }).where(eq(usersTable.id, id)); }
  async update(id: string, input: UpdateUserInput) {
    const expectedUpdatedBefore = input.expectedUpdatedAt
      ? new Date(input.expectedUpdatedAt.getTime() + 1)
      : null;
    const [row] = await this.db.update(usersTable).set({
      accountStatus: input.accountStatus,
      blockedUntil: input.blockedUntil,
      emailVerified: input.emailVerified,
      name: input.name,
      sessionVersion: input.sessionVersion,
      updatedAt: sql`greatest(clock_timestamp(), ${usersTable.updatedAt} + interval '1 millisecond')`,
    }).where(input.expectedUpdatedAt
      ? and(
          eq(usersTable.id, id),
          gte(usersTable.updatedAt, input.expectedUpdatedAt),
          lt(usersTable.updatedAt, expectedUpdatedBefore!),
        )
      : eq(usersTable.id, id)).returning();
    return row ? mapUser(row) : null;
  }
}

class InMemoryUserRepository implements UserRepository {
  constructor(private readonly store = new Map<string, User>()) {}
  async create(input: CreateUserInput) {
    const now = new Date();
    const user: User = { accountStatus: "active", blockedUntil: null, createdAt: now, email: input.email, emailVerified: input.emailVerified, id: createUuidV7(), name: input.name, sessionVersion: input.sessionVersion ?? 1, updatedAt: now };
    this.store.set(user.id, user);
    return user;
  }
  async delete(id: string) { return this.store.delete(id); }
  async findByEmail(email: string) { return [...this.store.values()].find((user) => user.email === email) ?? null; }
  async findById(id: string) { return this.store.get(id) ?? null; }
  async incrementSessionVersion(id: string) {
    const current = this.store.get(id);
    if (!current) return null;
    const next = { ...current, sessionVersion: current.sessionVersion + 1, updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)) };
    this.store.set(id, next);
    return next;
  }
  async recordSeen(_id: string, _seenAt: Date) {}
  async update(id: string, input: UpdateUserInput) {
    const current = this.store.get(id);
    if (!current || (input.expectedUpdatedAt && current.updatedAt.getTime() !== input.expectedUpdatedAt.getTime())) return null;
    const next: User = {
      ...current,
      accountStatus: input.accountStatus ?? current.accountStatus,
      blockedUntil: input.blockedUntil === undefined ? current.blockedUntil : input.blockedUntil,
      emailVerified: input.emailVerified ?? current.emailVerified,
      name: input.name ?? current.name,
      sessionVersion: input.sessionVersion ?? current.sessionVersion,
      updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
    };
    this.store.set(id, next);
    return next;
  }
}

export interface MemoryAccountStores { users: Map<string, User> }
export const createMemoryAccountStores = (): MemoryAccountStores => ({ users: new Map() });
export const createDrizzleAccountRepositories = (db: Database) => ({ userRepository: new DrizzleUserRepository(db) });
export const createInMemoryAccountRepositories = (stores = createMemoryAccountStores()) => ({ userRepository: new InMemoryUserRepository(stores.users) });
export interface AccountRepositorySet {
  userRepository: UserRepository;
}
