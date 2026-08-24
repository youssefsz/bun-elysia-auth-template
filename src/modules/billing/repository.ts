import { and, asc, eq, gt, inArray, lte, or, sql } from "drizzle-orm";
import type { AppDatabase } from "@/core/database/client";
import { createUuidV7 } from "@/core/ids";
import {
  entitlementGrantsTable,
  entitlementHistoryTable,
  entitlementSnapshotsTable,
  revenueCatAliasesTable,
  revenueCatCustomersTable,
  revenueCatWebhookEventsTable,
} from "@/db/schema";
import type { EntitlementSnapshot } from "./types";

export interface RevenueCatWebhookInput {
  customerId: string | null;
  eventId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

export interface PendingRevenueCatWebhook extends RevenueCatWebhookInput {
  attempts: number;
}

export interface BillingRepository {
  claimWebhook(now: Date, maxAttempts: number, processingTimeoutSeconds: number): Promise<PendingRevenueCatWebhook | null>;
  completeWebhook(eventId: string): Promise<void>;
  effectiveEntitlement(customerId: string, identifier: string, now: Date): Promise<EntitlementSnapshot>;
  failWebhook(eventId: string, now: Date, maxAttempts: number, errorCode: string): Promise<"dead_letter" | "pending">;
  findCustomerByUserId(userId: string): Promise<string | null>;
  findUserIdByCustomerId(customerId: string): Promise<string | null>;
  getOrCreateCustomer(userId: string): Promise<string>;
  grant(input: { adminId: string; customerId: string; expiresAt: Date | null; reason: string }): Promise<string>;
  listCustomersNeedingRepair(before: Date, limit: number): Promise<string[]>;
  receiveWebhook(input: RevenueCatWebhookInput): Promise<{ duplicate: boolean }>;
  recordAlias(alias: string, customerId: string): Promise<void>;
  revokeGrant(grantId: string, now: Date): Promise<boolean>;
  saveSnapshot(customerId: string, snapshot: EntitlementSnapshot): Promise<void>;
}

const freeEntitlement = (identifier: string, now: Date): EntitlementSnapshot => ({
  accessState: "inactive",
  billingWarning: false,
  expiresAt: null,
  hasPremiumAccess: false,
  identifier,
  isStale: false,
  plan: "free",
  productIdentifier: null,
  source: "none",
  verifiedAt: now,
});

const mapSnapshot = (row: typeof entitlementSnapshotsTable.$inferSelect): EntitlementSnapshot => ({
  accessState: row.accessState as EntitlementSnapshot["accessState"],
  billingWarning: row.billingWarning,
  expiresAt: row.expiresAt,
  hasPremiumAccess: row.hasPremiumAccess,
  identifier: row.identifier,
  isStale: row.isStale,
  plan: row.hasPremiumAccess ? "premium" : "free",
  productIdentifier: row.productIdentifier,
  source: row.source as EntitlementSnapshot["source"],
  verifiedAt: row.verifiedAt,
});

export class DrizzleBillingRepository implements BillingRepository {
  constructor(private readonly db: AppDatabase) {}

  async getOrCreateCustomer(userId: string) {
    const existing = await this.findCustomerByUserId(userId);
    if (existing) return existing;
    const customerId = `rc_${createUuidV7().replaceAll("-", "")}`;
    await this.db.insert(revenueCatCustomersTable).values({ customerId, userId }).onConflictDoNothing();
    return (await this.findCustomerByUserId(userId)) ?? customerId;
  }

  async findCustomerByUserId(userId: string) {
    const row = await this.db.query.revenueCatCustomersTable.findFirst({ where: eq(revenueCatCustomersTable.userId, userId) });
    return row?.customerId ?? null;
  }

  async findUserIdByCustomerId(customerId: string) {
    const direct = await this.db.query.revenueCatCustomersTable.findFirst({ where: eq(revenueCatCustomersTable.customerId, customerId) });
    if (direct) return direct.userId;
    const alias = await this.db.query.revenueCatAliasesTable.findFirst({ where: eq(revenueCatAliasesTable.alias, customerId) });
    if (!alias) return null;
    const customer = await this.db.query.revenueCatCustomersTable.findFirst({ where: eq(revenueCatCustomersTable.customerId, alias.customerId) });
    return customer?.userId ?? null;
  }

  async saveSnapshot(customerId: string, snapshot: EntitlementSnapshot) {
    const values = {
      accessState: snapshot.accessState,
      billingWarning: snapshot.billingWarning,
      customerId,
      expiresAt: snapshot.expiresAt,
      hasPremiumAccess: snapshot.hasPremiumAccess,
      identifier: snapshot.identifier,
      isStale: snapshot.isStale,
      productIdentifier: snapshot.productIdentifier,
      source: snapshot.source,
      verifiedAt: snapshot.verifiedAt,
    };
    await this.db.insert(entitlementSnapshotsTable).values(values).onConflictDoUpdate({
      target: entitlementSnapshotsTable.customerId,
      set: values,
    });
    await this.db.insert(entitlementHistoryTable).values({
      customerId,
      id: createUuidV7(),
      snapshot: { ...snapshot, expiresAt: snapshot.expiresAt?.toISOString() ?? null, verifiedAt: snapshot.verifiedAt.toISOString() },
      source: snapshot.source,
    });
  }

  async effectiveEntitlement(customerId: string, identifier: string, now: Date) {
    const grant = await this.db.query.entitlementGrantsTable.findFirst({
      orderBy: (table, { desc }) => desc(table.createdAt),
      where: and(eq(entitlementGrantsTable.customerId, customerId), eq(entitlementGrantsTable.active, true), or(sql`${entitlementGrantsTable.expiresAt} is null`, gt(entitlementGrantsTable.expiresAt, now))),
    });
    if (grant) return {
      ...freeEntitlement(identifier, now),
      accessState: "current" as const,
      expiresAt: grant.expiresAt,
      hasPremiumAccess: true,
      plan: "premium" as const,
      source: "manual" as const,
    };
    const row = await this.db.query.entitlementSnapshotsTable.findFirst({ where: eq(entitlementSnapshotsTable.customerId, customerId) });
    return row ? mapSnapshot(row) : freeEntitlement(identifier, now);
  }

  async grant(input: { adminId: string; customerId: string; expiresAt: Date | null; reason: string }) {
    const id = createUuidV7();
    await this.db.insert(entitlementGrantsTable).values({ ...input, id });
    return id;
  }

  async revokeGrant(grantId: string, now: Date) {
    const rows = await this.db.update(entitlementGrantsTable).set({ active: false, revokedAt: now }).where(and(eq(entitlementGrantsTable.id, grantId), eq(entitlementGrantsTable.active, true))).returning({ id: entitlementGrantsTable.id });
    return rows.length > 0;
  }

  async recordAlias(alias: string, customerId: string) {
    await this.db.insert(revenueCatAliasesTable).values({ alias, customerId }).onConflictDoUpdate({ target: revenueCatAliasesTable.alias, set: { customerId } });
  }

  async receiveWebhook(input: RevenueCatWebhookInput) {
    const rows = await this.db.insert(revenueCatWebhookEventsTable).values(input).onConflictDoNothing().returning({ eventId: revenueCatWebhookEventsTable.eventId });
    return { duplicate: rows.length === 0 };
  }

  async claimWebhook(now: Date, maxAttempts: number, processingTimeoutSeconds: number) {
    const stale = new Date(now.getTime() - processingTimeoutSeconds * 1_000);
    const row = await this.db.query.revenueCatWebhookEventsTable.findFirst({
      orderBy: [asc(revenueCatWebhookEventsTable.nextAttemptAt), asc(revenueCatWebhookEventsTable.createdAt)],
      where: and(
        inArray(revenueCatWebhookEventsTable.state, ["pending", "processing"]),
        sql`${revenueCatWebhookEventsTable.attempts} < ${maxAttempts}`,
        or(and(eq(revenueCatWebhookEventsTable.state, "pending"), lte(revenueCatWebhookEventsTable.nextAttemptAt, now)), and(eq(revenueCatWebhookEventsTable.state, "processing"), lte(revenueCatWebhookEventsTable.nextAttemptAt, stale))),
      ),
    });
    if (!row) return null;
    const [claimed] = await this.db.update(revenueCatWebhookEventsTable).set({ attempts: row.attempts + 1, state: "processing", nextAttemptAt: now }).where(and(eq(revenueCatWebhookEventsTable.eventId, row.eventId), eq(revenueCatWebhookEventsTable.attempts, row.attempts))).returning();
    return claimed ? { attempts: claimed.attempts, customerId: claimed.customerId, eventId: claimed.eventId, eventType: claimed.eventType, payload: claimed.payload } : null;
  }

  async completeWebhook(eventId: string) {
    await this.db.update(revenueCatWebhookEventsTable).set({ state: "complete", lastErrorCode: null }).where(eq(revenueCatWebhookEventsTable.eventId, eventId));
  }

  async failWebhook(eventId: string, now: Date, maxAttempts: number, errorCode: string) {
    const row = await this.db.query.revenueCatWebhookEventsTable.findFirst({ where: eq(revenueCatWebhookEventsTable.eventId, eventId) });
    if (!row) return "dead_letter";
    const dead = row.attempts >= maxAttempts;
    await this.db.update(revenueCatWebhookEventsTable).set({
      lastErrorCode: errorCode.slice(0, 120),
      nextAttemptAt: new Date(now.getTime() + Math.min(2 ** row.attempts * 30_000, 86_400_000)),
      state: dead ? "dead_letter" : "pending",
    }).where(eq(revenueCatWebhookEventsTable.eventId, eventId));
    return dead ? "dead_letter" : "pending";
  }

  async listCustomersNeedingRepair(before: Date, limit: number) {
    const rows = await this.db.select({ customerId: revenueCatCustomersTable.customerId }).from(revenueCatCustomersTable).leftJoin(entitlementSnapshotsTable, eq(revenueCatCustomersTable.customerId, entitlementSnapshotsTable.customerId)).where(or(sql`${entitlementSnapshotsTable.customerId} is null`, lte(entitlementSnapshotsTable.verifiedAt, before))).limit(limit);
    return rows.map((row) => row.customerId);
  }
}

export class InMemoryBillingRepository implements BillingRepository {
  private readonly customers = new Map<string, string>();
  private readonly aliases = new Map<string, string>();
  private readonly snapshots = new Map<string, EntitlementSnapshot>();
  private readonly grants = new Map<string, { active: boolean; customerId: string; expiresAt: Date | null }>();
  private readonly webhooks = new Map<string, PendingRevenueCatWebhook & { nextAttemptAt: Date; state: string }>();

  async getOrCreateCustomer(userId: string) {
    const existing = this.customers.get(userId);
    if (existing) return existing;
    const id = `rc_${createUuidV7().replaceAll("-", "")}`;
    this.customers.set(userId, id);
    return id;
  }
  async findCustomerByUserId(userId: string) { return this.customers.get(userId) ?? null; }
  async findUserIdByCustomerId(customerId: string) {
    const resolved = this.aliases.get(customerId) ?? customerId;
    return [...this.customers.entries()].find(([, id]) => id === resolved)?.[0] ?? null;
  }
  async saveSnapshot(customerId: string, snapshot: EntitlementSnapshot) { this.snapshots.set(customerId, snapshot); }
  async effectiveEntitlement(customerId: string, identifier: string, now: Date) {
    const grant = [...this.grants.values()].find((item) => item.customerId === customerId && item.active && (!item.expiresAt || item.expiresAt > now));
    return grant ? { ...freeEntitlement(identifier, now), accessState: "current" as const, expiresAt: grant.expiresAt, hasPremiumAccess: true, plan: "premium" as const, source: "manual" as const } : this.snapshots.get(customerId) ?? freeEntitlement(identifier, now);
  }
  async grant(input: { adminId: string; customerId: string; expiresAt: Date | null; reason: string }) { const id = createUuidV7(); this.grants.set(id, { active: true, customerId: input.customerId, expiresAt: input.expiresAt }); return id; }
  async revokeGrant(id: string, _now: Date) { const item = this.grants.get(id); if (!item?.active) return false; item.active = false; return true; }
  async recordAlias(alias: string, customerId: string) { this.aliases.set(alias, customerId); }
  async receiveWebhook(input: RevenueCatWebhookInput) { if (this.webhooks.has(input.eventId)) return { duplicate: true }; this.webhooks.set(input.eventId, { ...input, attempts: 0, nextAttemptAt: new Date(), state: "pending" }); return { duplicate: false }; }
  async claimWebhook(now: Date, maxAttempts: number) { const item = [...this.webhooks.values()].find((value) => value.state === "pending" && value.attempts < maxAttempts && value.nextAttemptAt <= now); if (!item) return null; item.attempts += 1; item.state = "processing"; return item; }
  async completeWebhook(eventId: string) { const item = this.webhooks.get(eventId); if (item) item.state = "complete"; }
  async failWebhook(eventId: string, now: Date, maxAttempts: number) { const item = this.webhooks.get(eventId); if (!item) return "dead_letter" as const; const dead = item.attempts >= maxAttempts; item.state = dead ? "dead_letter" : "pending"; item.nextAttemptAt = new Date(now.getTime() + 30_000); return dead ? "dead_letter" as const : "pending" as const; }
  async listCustomersNeedingRepair(before: Date, limit: number) { return [...this.customers.values()].filter((id) => !this.snapshots.get(id) || this.snapshots.get(id)!.verifiedAt <= before).slice(0, limit); }
}
