import { and, asc, eq, inArray, lt, lte, or } from "drizzle-orm";
import type { AppDatabase } from "@/core/database/client";
import { accountDeletionCleanupJobsTable, deletionReceiptsTable, loginHistoryTable } from "@/db/schema";
import { createUuidV7 } from "@/core/ids";

export interface CleanupJob {
  accountReference: string;
  attempts: number;
  credential: string | null;
  id: string;
  integrationKey: string;
  payload: Record<string, unknown>;
}

export interface PrivacyRepository {
  claimCleanup(now: Date, processingTimeoutSeconds: number, maxAttempts: number): Promise<CleanupJob | null>;
  completeCleanup(id: string): Promise<void>;
  deleteCleanup(ids: string[]): Promise<void>;
  enqueueCleanup(input: Omit<CleanupJob, "attempts" | "id">): Promise<string>;
  failCleanup(id: string, now: Date, maxAttempts: number, errorCode: string): Promise<"dead_letter" | "pending">;
  recordDeletionReceipt(accountReference: string, requestedAt: Date, integrations: string[]): Promise<void>;
  recordLogin(input: { accountReference: string; client: string | null; ipHash: string | null; outcome: string; provider: string; userId: string | null }): Promise<void>;
}

export class DrizzlePrivacyRepository implements PrivacyRepository {
  constructor(private readonly db: AppDatabase) {}
  async enqueueCleanup(input: Omit<CleanupJob, "attempts" | "id">) {
    const id = createUuidV7();
    await this.db.insert(accountDeletionCleanupJobsTable).values({ ...input, id });
    return id;
  }
  async claimCleanup(now: Date, processingTimeoutSeconds: number, maxAttempts: number) {
    const stale = new Date(now.getTime() - processingTimeoutSeconds * 1_000);
    const row = await this.db.query.accountDeletionCleanupJobsTable.findFirst({
      orderBy: [asc(accountDeletionCleanupJobsTable.nextAttemptAt), asc(accountDeletionCleanupJobsTable.createdAt)],
      where: and(
        inArray(accountDeletionCleanupJobsTable.state, ["pending", "processing"]),
        lt(accountDeletionCleanupJobsTable.attempts, maxAttempts),
        or(
          and(
            eq(accountDeletionCleanupJobsTable.state, "pending"),
            lte(accountDeletionCleanupJobsTable.nextAttemptAt, now),
          ),
          and(
            eq(accountDeletionCleanupJobsTable.state, "processing"),
            lte(accountDeletionCleanupJobsTable.updatedAt, stale),
          ),
        ),
      ),
    });
    if (!row) return null;
    const [claimed] = await this.db.update(accountDeletionCleanupJobsTable).set({ attempts: row.attempts + 1, state: "processing", updatedAt: now }).where(and(eq(accountDeletionCleanupJobsTable.id, row.id), eq(accountDeletionCleanupJobsTable.attempts, row.attempts))).returning();
    return claimed ? { accountReference: claimed.accountReference, attempts: claimed.attempts, credential: claimed.credential, id: claimed.id, integrationKey: claimed.integrationKey, payload: claimed.payload } : null;
  }
  async completeCleanup(id: string) { await this.db.update(accountDeletionCleanupJobsTable).set({ state: "complete", updatedAt: new Date(), lastErrorCode: null }).where(eq(accountDeletionCleanupJobsTable.id, id)); }
  async deleteCleanup(ids: string[]) { if (ids.length) await this.db.delete(accountDeletionCleanupJobsTable).where(inArray(accountDeletionCleanupJobsTable.id, ids)); }
  async failCleanup(id: string, now: Date, maxAttempts: number, errorCode: string) {
    const row = await this.db.query.accountDeletionCleanupJobsTable.findFirst({ where: eq(accountDeletionCleanupJobsTable.id, id) });
    if (!row) return "dead_letter";
    const dead = row.attempts >= maxAttempts;
    await this.db.update(accountDeletionCleanupJobsTable).set({
      lastErrorCode: errorCode.slice(0, 120),
      nextAttemptAt: new Date(now.getTime() + Math.min(2 ** row.attempts * 30_000, 86_400_000)),
      state: dead ? "dead_letter" : "pending",
      updatedAt: now,
    }).where(eq(accountDeletionCleanupJobsTable.id, id));
    return dead ? "dead_letter" : "pending";
  }
  async recordDeletionReceipt(accountReference: string, requestedAt: Date, integrations: string[]) {
    await this.db.insert(deletionReceiptsTable).values({ accountReference, cleanupIntegrations: integrations, requestedAt }).onConflictDoNothing();
  }
  async recordLogin(input: { accountReference: string; client: string | null; ipHash: string | null; outcome: string; provider: string; userId: string | null }) {
    await this.db.insert(loginHistoryTable).values({ ...input, id: createUuidV7() });
  }
}

export class InMemoryPrivacyRepository implements PrivacyRepository {
  private readonly jobs = new Map<string, CleanupJob & { nextAttemptAt: Date; state: string }>();
  readonly receipts = new Map<string, { integrations: string[]; requestedAt: Date }>();
  readonly logins: Array<Record<string, unknown>> = [];
  async enqueueCleanup(input: Omit<CleanupJob, "attempts" | "id">) { const id = createUuidV7(); this.jobs.set(id, { ...input, attempts: 0, id, nextAttemptAt: new Date(), state: "pending" }); return id; }
  async claimCleanup(now: Date, _timeout: number, maxAttempts: number) { const item = [...this.jobs.values()].find((job) => job.state === "pending" && job.attempts < maxAttempts && job.nextAttemptAt <= now); if (!item) return null; item.attempts += 1; item.state = "processing"; return item; }
  async completeCleanup(id: string) { const item = this.jobs.get(id); if (item) item.state = "complete"; }
  async deleteCleanup(ids: string[]) { for (const id of ids) this.jobs.delete(id); }
  async failCleanup(id: string, now: Date, maxAttempts: number) { const item = this.jobs.get(id); if (!item) return "dead_letter" as const; const dead = item.attempts >= maxAttempts; item.state = dead ? "dead_letter" : "pending"; item.nextAttemptAt = new Date(now.getTime() + 30_000); return dead ? "dead_letter" as const : "pending" as const; }
  async recordDeletionReceipt(accountReference: string, requestedAt: Date, integrations: string[]) { this.receipts.set(accountReference, { integrations, requestedAt }); }
  async recordLogin(input: Record<string, unknown>) { this.logins.push(input); }
}
