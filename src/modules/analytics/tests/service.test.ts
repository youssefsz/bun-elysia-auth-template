import { describe, expect, test } from "bun:test";
import { createTestConfig } from "@/test/config";
import { AnalyticsService, AnalyticsWorker } from "../service";

const logger = { error() {}, info() {}, warn() {} };

describe("analytics", () => {
  test("reports unavailable and awaiting-coverage states instead of synthetic zeroes", async () => {
    const repository = { async hasTelemetryCoverage() { return false; }, async read() { return []; }, async state() { return undefined; } };
    const disabled = new AnalyticsService(repository, createTestConfig({ analyticsEnabled: true, telemetryEnabled: false }));
    expect(await disabled.read("onboarding")).toEqual({ reason: "telemetry_disabled", state: "unavailable" });
    const awaiting = new AnalyticsService(repository, createTestConfig({ analyticsEnabled: true, telemetryEnabled: true }));
    expect(await awaiting.read("retention")).toEqual({ reason: "telemetry_has_no_coverage", state: "awaiting_coverage" });
  });

  test("honors lease contention and recomputes the current day plus correction window", async () => {
    const days: string[] = [];
    let leaseAvailable = false;
    const completedWatermarks: Array<string | null> = [];
    const repository = {
      async acquireLease() { return leaseAvailable; },
      async complete(watermark: string | null) { completedWatermarks.push(watermark); },
      async coverageStartDate() { return "2026-08-24"; },
      async recordFailure() { return 1; },
      async recompute(day: string) { days.push(day); },
      async releaseLease() {},
      async renewLease() { return true; },
      async state() { return undefined; },
    };
    const worker = new AnalyticsWorker(repository, createTestConfig({ analyticsCorrectionWindowDays: 2, analyticsEnabled: true }), logger);
    const now = new Date("2026-08-24T12:00:00.000Z");
    expect(await worker.runOnce(now)).toBe(false);
    leaseAvailable = true;
    expect(await worker.runOnce(now)).toBe(true);
    expect(days).toEqual(["2026-08-22", "2026-08-23", "2026-08-24"]);
    expect(completedWatermarks).toEqual([null]);
  });

  test("catches the watermark up after an outage before refreshing correction days", async () => {
    const days: string[] = [];
    const completedWatermarks: Array<string | null> = [];
    const repository = {
      async acquireLease() { return true; },
      async complete(watermark: string | null) { completedWatermarks.push(watermark); },
      async coverageStartDate() { return "2026-08-18"; },
      async recordFailure() { return 1; },
      async recompute(day: string) { days.push(day); },
      async releaseLease() {},
      async renewLease() { return true; },
      async state() {
        return { failureCount: 0, key: "daily", lastCompletedAt: null, lastErrorCode: null, leaseExpiresAt: null, leaseOwner: null, watermarkDate: "2026-08-19" };
      },
    };
    const worker = new AnalyticsWorker(repository, createTestConfig({ analyticsCorrectionWindowDays: 2, analyticsEnabled: true }), logger);
    expect(await worker.runOnce(new Date("2026-08-24T12:00:00.000Z"))).toBe(true);
    expect(days).toEqual(["2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23", "2026-08-24"]);
    expect(completedWatermarks).toEqual(["2026-08-23"]);
  });
});
