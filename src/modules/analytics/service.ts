import type { AppConfig } from "@/config/env";
import { createUuidV7 } from "@/core/ids";
import type { Logger } from "@/core/logging/logger";
import { PollingLoop } from "@/core/workers/polling-loop";
import type { AnalyticsRepository } from "./repository";
import type { AnalyticsGroup, AnalyticsReadout } from "./types";

const utcDate = (date: Date) => date.toISOString().slice(0, 10);
const dateFromUtcDay = (day: string) => new Date(`${day}T00:00:00.000Z`);
const addDays = (day: string, amount: number) => utcDate(new Date(dateFromUtcDay(day).getTime() + amount * 86_400_000));
const daysBetween = (from: string, through: string) => {
  const days: string[] = [];
  for (let day = from; day <= through; day = addDays(day, 1)) days.push(day);
  return days;
};

export class AnalyticsService {
  constructor(private readonly repository: Pick<AnalyticsRepository, "hasTelemetryCoverage" | "read" | "state">, private readonly config: AppConfig) {}
  async read(group: AnalyticsGroup): Promise<AnalyticsReadout> {
    if (["activity", "onboarding", "retention"].includes(group) && !this.config.telemetryEnabled) return { reason: "telemetry_disabled", state: "unavailable" };
    if (["activity", "onboarding", "retention"].includes(group) && !await this.repository.hasTelemetryCoverage()) return { reason: "telemetry_has_no_coverage", state: "awaiting_coverage" };
    if (group === "subscriptions" && !this.config.revenueCatEnabled) return { reason: "revenuecat_disabled", state: "unavailable" };
    if (group === "subscriptions" && (this.config.revenueCatMonthlyProductIds.length === 0 || this.config.revenueCatAnnualProductIds.length === 0)) return { reason: "product_mappings_not_configured", state: "unavailable" };
    const data = await this.repository.read(group);
    if (data.length === 0) return { reason: "analytics_worker_has_not_completed", state: "awaiting_coverage" };
    return { data, state: "available" };
  }
  async overview() {
    const [users, activity, subscriptions, worker] = await Promise.all([this.read("users"), this.read("activity"), this.read("subscriptions"), this.repository.state()]);
    return { activity, subscriptions, users, worker: { failureCount: worker?.failureCount ?? null, lastCompletedAt: worker?.lastCompletedAt ?? null, watermarkDate: worker?.watermarkDate ?? null } };
  }
}

export class AnalyticsWorker {
  private readonly owner = createUuidV7();
  private readonly loop: PollingLoop;
  constructor(private readonly repository: Pick<AnalyticsRepository, "acquireLease" | "complete" | "coverageStartDate" | "recordFailure" | "recompute" | "releaseLease" | "renewLease" | "state">, private readonly config: AppConfig, private readonly logger: Logger) {
    this.loop = new PollingLoop(
      () => this.tick(),
      (error) => this.logger.error("analytics.loop_failed", { code: error instanceof Error ? error.name : "unknown" }),
    );
  }
  start() { this.loop.start(); }
  isRunning() { return this.loop.isRunning(); }
  stop() { return this.loop.stop(); }
  async runOnce(now = new Date()) {
    if (!await this.repository.acquireLease(this.owner, now, this.config.analyticsLeaseSeconds)) return false;
    try {
      const today = utcDate(now);
      const yesterday = addDays(today, -1);
      const state = await this.repository.state();
      const coverageStart = await this.repository.coverageStartDate();
      const catchupStart = state?.watermarkDate ? addDays(state.watermarkDate, 1) : coverageStart;
      const correctionStart = addDays(today, -this.config.analyticsCorrectionWindowDays);
      const days = new Set(daysBetween(correctionStart, today));
      if (catchupStart && catchupStart <= yesterday) {
        for (const day of daysBetween(catchupStart, yesterday)) days.add(day);
      }
      for (const day of [...days].sort()) {
        if (!await this.repository.renewLease(this.owner, new Date(), this.config.analyticsLeaseSeconds)) throw new Error("ANALYTICS_LEASE_LOST");
        await this.repository.recompute(day);
      }
      const watermarkDate = coverageStart && coverageStart <= yesterday
        ? state?.watermarkDate && state.watermarkDate > yesterday ? state.watermarkDate : yesterday
        : state?.watermarkDate ?? null;
      await this.repository.complete(watermarkDate, new Date());
    } finally { await this.repository.releaseLease(this.owner); }
    return true;
  }
  private async tick() {
    try {
      await this.runOnce();
      return this.config.analyticsRefreshIntervalSeconds * 1_000;
    } catch (error) {
      const failures = await this.repository.recordFailure(error instanceof Error ? error.name : "unknown");
      this.logger.error("analytics.worker_failed", { code: error instanceof Error ? error.name : "unknown" });
      return Math.min(this.config.analyticsRefreshIntervalSeconds * 1_000 * 2 ** Math.min(failures, 8), 3_600_000);
    }
  }
}
