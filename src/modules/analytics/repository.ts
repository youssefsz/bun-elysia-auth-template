import { and, count, eq, gte, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { AppDatabase } from "@/core/database/client";
import type { AppConfig } from "@/config/env";
import { accountDeletionCleanupJobsTable, analyticsWorkerStateTable, authProvidersTable, dailyAnalyticsTable, entitlementGrantsTable, entitlementHistoryTable, entitlementSnapshotsTable, loginHistoryTable, revenueCatWebhookEventsTable, telemetryEventsTable, usersTable } from "@/db/schema";
import type { AnalyticsGroup } from "./types";

const bounds = (date: string) => {
  const start = new Date(`${date}T00:00:00.000Z`);
  return { end: new Date(start.getTime() + 86_400_000), start };
};

export class AnalyticsRepository {
  constructor(private readonly db: AppDatabase, private readonly config: AppConfig) {}

  async acquireLease(owner: string, now: Date, leaseSeconds: number) {
    const expires = new Date(now.getTime() + leaseSeconds * 1_000);
    await this.db.insert(analyticsWorkerStateTable).values({ key: "daily" }).onConflictDoNothing();
    const rows = await this.db.update(analyticsWorkerStateTable).set({ leaseExpiresAt: expires, leaseOwner: owner }).where(and(
      eq(analyticsWorkerStateTable.key, "daily"),
      or(
        eq(analyticsWorkerStateTable.leaseOwner, owner),
        isNull(analyticsWorkerStateTable.leaseExpiresAt),
        lte(analyticsWorkerStateTable.leaseExpiresAt, now),
      ),
    )).returning({ key: analyticsWorkerStateTable.key });
    return rows.length > 0;
  }
  async renewLease(owner: string, now: Date, leaseSeconds: number) {
    const rows = await this.db.update(analyticsWorkerStateTable).set({ leaseExpiresAt: new Date(now.getTime() + leaseSeconds * 1_000) }).where(and(eq(analyticsWorkerStateTable.key, "daily"), eq(analyticsWorkerStateTable.leaseOwner, owner))).returning({ key: analyticsWorkerStateTable.key });
    return rows.length > 0;
  }
  async releaseLease(owner: string) { await this.db.update(analyticsWorkerStateTable).set({ leaseExpiresAt: null, leaseOwner: null }).where(and(eq(analyticsWorkerStateTable.key, "daily"), eq(analyticsWorkerStateTable.leaseOwner, owner))); }

  async recompute(date: string) {
    const { start, end } = bounds(date);
    const endIso = end.toISOString();
    const one = async (table: PgTable, timestamp: PgColumn, where?: SQL) => Number((await this.db.select({ total: count() }).from(table).where(and(gte(timestamp, start), lt(timestamp, end), where)))[0]?.total ?? 0);
    const retentionFor = async (cohortDaysBefore: number) => {
      const cohortStart = new Date(start.getTime() - cohortDaysBefore * 86_400_000);
      const cohortEnd = new Date(cohortStart.getTime() + 86_400_000);
      const [row] = await this.db.select({
        cohort: sql<number>`count(distinct ${usersTable.id})`,
        retained: sql<number>`count(distinct ${telemetryEventsTable.userId})`,
      }).from(usersTable).leftJoin(telemetryEventsTable, and(
        eq(telemetryEventsTable.userId, usersTable.id),
        gte(telemetryEventsTable.occurredAt, start),
        lt(telemetryEventsTable.occurredAt, end),
      )).where(and(gte(usersTable.createdAt, cohortStart), lt(usersTable.createdAt, cohortEnd)));
      const cohort = Number(row?.cohort ?? 0);
      const retained = Number(row?.retained ?? 0);
      return { cohort, rate: cohort > 0 ? retained / cohort : null, retained };
    };
    const latestProviderAccess = async (productIds?: string[]) => {
      const productFilter = productIds?.length
        ? sql`and latest.snapshot->>'productIdentifier' in (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})`
        : sql``;
      const result = await this.db.execute(sql`
        with latest as (
          select distinct on (customer_id) customer_id, snapshot
          from ${entitlementHistoryTable}
          where created_at < ${endIso}
          order by customer_id, created_at desc
        )
        select count(*)::int as total
        from latest
        where latest.snapshot->>'hasPremiumAccess' = 'true' ${productFilter}
      `);
      const row = Array.from(result as Iterable<{ total: number }>)[0];
      return Number(row?.total ?? 0);
    };
    const effectivePremiumAccess = async () => {
      const result = await this.db.execute(sql`
        with latest_provider as (
          select distinct on (customer_id) customer_id, snapshot
          from ${entitlementHistoryTable}
          where created_at < ${endIso}
          order by customer_id, created_at desc
        ), entitled_customers as (
          select customer_id from latest_provider where snapshot->>'hasPremiumAccess' = 'true'
          union
          select customer_id from ${entitlementGrantsTable}
          where created_at < ${endIso}
            and (expires_at is null or expires_at >= ${endIso})
            and (revoked_at is null or revoked_at >= ${endIso})
        )
        select count(*)::int as total from entitled_customers
      `);
      const row = Array.from(result as Iterable<{ total: number }>)[0];
      return Number(row?.total ?? 0);
    };
    const [registrations, totalUsers, activeUsers, appActiveInstallations, telemetryCount, onboardingStarted, onboardingCompleted, onboardingDuration, premiumSnapshots, monthlyActive, annualActive, webhookReceived, webhookFailures, cleanupReceived, cleanupFailures, providerRows, outcomeRows, day1, day7] = await Promise.all([
      one(usersTable, usersTable.createdAt),
      this.db.select({ total: count() }).from(usersTable).where(lt(usersTable.createdAt, end)).then((rows) => Number(rows[0]?.total ?? 0)),
      one(usersTable, usersTable.lastSeenAt),
      this.db.select({ total: sql<number>`count(distinct ${telemetryEventsTable.installationId})` }).from(telemetryEventsTable).where(and(gte(telemetryEventsTable.occurredAt, start), lt(telemetryEventsTable.occurredAt, end))).then((rows) => Number(rows[0]?.total ?? 0)),
      one(telemetryEventsTable, telemetryEventsTable.occurredAt),
      one(telemetryEventsTable, telemetryEventsTable.occurredAt, eq(telemetryEventsTable.eventName, "onboarding_started")),
      one(telemetryEventsTable, telemetryEventsTable.occurredAt, eq(telemetryEventsTable.eventName, "onboarding_completed")),
      this.db.select({ average: sql<number | null>`avg((${telemetryEventsTable.properties}->>'durationMs')::numeric)` }).from(telemetryEventsTable).where(and(gte(telemetryEventsTable.occurredAt, start), lt(telemetryEventsTable.occurredAt, end), eq(telemetryEventsTable.eventName, "onboarding_completed"))).then((rows) => rows[0]?.average === null || rows[0]?.average === undefined ? null : Number(rows[0].average)),
      effectivePremiumAccess(),
      this.config.revenueCatMonthlyProductIds.length ? latestProviderAccess(this.config.revenueCatMonthlyProductIds) : 0,
      this.config.revenueCatAnnualProductIds.length ? latestProviderAccess(this.config.revenueCatAnnualProductIds) : 0,
      one(revenueCatWebhookEventsTable, revenueCatWebhookEventsTable.createdAt),
      one(revenueCatWebhookEventsTable, revenueCatWebhookEventsTable.createdAt, eq(revenueCatWebhookEventsTable.state, "dead_letter")),
      one(accountDeletionCleanupJobsTable, accountDeletionCleanupJobsTable.createdAt),
      one(accountDeletionCleanupJobsTable, accountDeletionCleanupJobsTable.createdAt, eq(accountDeletionCleanupJobsTable.state, "dead_letter")),
      this.db.select({ provider: authProvidersTable.provider, total: count() }).from(authProvidersTable).where(and(gte(authProvidersTable.createdAt, start), lt(authProvidersTable.createdAt, end))).groupBy(authProvidersTable.provider),
      this.db.select({ outcome: loginHistoryTable.outcome, provider: loginHistoryTable.provider, total: count() }).from(loginHistoryTable).where(and(gte(loginHistoryTable.createdAt, start), lt(loginHistoryTable.createdAt, end))).groupBy(loginHistoryTable.provider, loginHistoryTable.outcome),
      retentionFor(1),
      retentionFor(7),
    ]);
    const metricKey = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replaceAll(/^_|_$/g, "").slice(0, 64);
    const providerMetrics = Object.fromEntries(providerRows.map((row) => [`providerLinks_${metricKey(row.provider)}`, Number(row.total)]));
    const outcomeMetrics = Object.fromEntries(outcomeRows.map((row) => [`login_${metricKey(row.provider)}_${metricKey(row.outcome)}`, Number(row.total)]));
    const groups: Record<AnalyticsGroup, Record<string, number | null>> = {
      users: { registrations, totalUsers },
      activity: { appActiveInstallations, backendActiveUsers: activeUsers, telemetryEvents: telemetryCount },
      authentication: { ...outcomeMetrics, ...providerMetrics },
      onboarding: { averageCompletionDurationMs: onboardingDuration, completed: onboardingCompleted, conversionRate: onboardingStarted > 0 ? onboardingCompleted / onboardingStarted : null, started: onboardingStarted },
      subscriptions: {
        annualActive,
        modeledArrUsd: this.config.revenueCatMonthlyListPriceUsd !== undefined && this.config.revenueCatAnnualListPriceUsd !== undefined ? monthlyActive * this.config.revenueCatMonthlyListPriceUsd * 12 + annualActive * this.config.revenueCatAnnualListPriceUsd : null,
        modeledMrrUsd: this.config.revenueCatMonthlyListPriceUsd !== undefined && this.config.revenueCatAnnualListPriceUsd !== undefined ? monthlyActive * this.config.revenueCatMonthlyListPriceUsd + annualActive * this.config.revenueCatAnnualListPriceUsd / 12 : null,
        monthlyActive,
        premiumSnapshots,
      },
      operations: { cleanupDeadLetters: cleanupFailures, cleanupJobsReceived: cleanupReceived, webhookDeadLetters: webhookFailures, webhookEventsReceived: webhookReceived },
      retention: { day1CohortUsers: day1.cohort, day1Rate: day1.rate, day1RetainedUsers: day1.retained, day7CohortUsers: day7.cohort, day7Rate: day7.rate, day7RetainedUsers: day7.retained },
    };
    await this.db.transaction(async (tx) => {
      for (const [group, metrics] of Object.entries(groups)) {
        await tx.insert(dailyAnalyticsTable).values({ date, group, metrics }).onConflictDoUpdate({ target: [dailyAnalyticsTable.date, dailyAnalyticsTable.group], set: { metrics, updatedAt: new Date() } });
      }
    });
  }

  async recordFailure(code: string) {
    const [state] = await this.db.update(analyticsWorkerStateTable).set({ failureCount: sql`${analyticsWorkerStateTable.failureCount} + 1`, lastErrorCode: code.slice(0, 120) }).where(eq(analyticsWorkerStateTable.key, "daily")).returning({ failureCount: analyticsWorkerStateTable.failureCount });
    return state?.failureCount ?? 1;
  }
  async complete(watermarkDate: string | null, now: Date) {
    await this.db.update(analyticsWorkerStateTable).set({ failureCount: 0, lastCompletedAt: now, lastErrorCode: null, watermarkDate }).where(eq(analyticsWorkerStateTable.key, "daily"));
  }
  async coverageStartDate() {
    const result = await this.db.execute(sql`
      select min(first_date)::text as first_date
      from (
        select min(created_at)::date as first_date from ${usersTable}
        union all select min(created_at)::date from ${loginHistoryTable}
        union all select min(occurred_at)::date from ${telemetryEventsTable}
        union all select min(verified_at)::date from ${entitlementSnapshotsTable}
      ) coverage
    `);
    const row = Array.from(result as Iterable<{ first_date: string | null }>)[0];
    return row?.first_date ?? null;
  }
  async read(group: AnalyticsGroup) {
    return this.db.select({ date: dailyAnalyticsTable.date, metrics: dailyAnalyticsTable.metrics }).from(dailyAnalyticsTable).where(eq(dailyAnalyticsTable.group, group)).orderBy(dailyAnalyticsTable.date);
  }
  async state() { return this.db.query.analyticsWorkerStateTable.findFirst({ where: eq(analyticsWorkerStateTable.key, "daily") }); }
  async hasTelemetryCoverage() { return Number((await this.db.select({ total: count() }).from(telemetryEventsTable))[0]?.total ?? 0) > 0; }
}
