import { describe, expect, test } from "bun:test";
import { createApp } from "@/app";
import { createTestConfig } from "@/test/config";

const paths = (app: ReturnType<typeof createApp>["app"]) => new Set(app.routes.map((route) => route.path));

describe("optional modules", () => {
  test("disabled modules expose no routes and start no workers", () => {
    const instance = createApp({ config: createTestConfig(), startWorkers: false });
    const registered = paths(instance.app);
    expect([...registered].some((path) => path.includes("/subscriptions"))).toBe(false);
    expect([...registered].some((path) => path.includes("/telemetry"))).toBe(false);
    expect([...registered].some((path) => path.includes("/admin"))).toBe(false);
    expect(instance.accountDeletionCleanupWorker.isRunning()).toBe(false);
    expect(instance.revenueCatRepairWorker).toBeNull();
    expect(instance.revenueCatWebhookWorker).toBeNull();
    expect(instance.analyticsWorker).toBeNull();
  });

  test("admin without billing omits manual-entitlement routes", async () => {
    const instance = createApp({ config: createTestConfig({ adminEnabled: true, databaseUrl: "postgres://starter:starter@127.0.0.1:1/mobile_backend_starter_route_test" }), initializeServices: false, startWorkers: false });
    const registered = paths(instance.app);
    expect(registered.has("/api/v1/admin/users/:id/entitlements")).toBe(false);
    expect(registered.has("/api/v1/admin/admins")).toBe(true);
    expect(instance.accountDeletionCleanupWorker.isRunning()).toBe(false);
    await instance.database.sql?.end({ timeout: 1 });
  });
});
