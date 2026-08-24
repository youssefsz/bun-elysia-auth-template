import { describe, expect, test } from "bun:test";
import { createTestConfig } from "@/test/config";
import { InMemoryBillingRepository } from "../repository";
import { BillingService, RevenueCatWebhookWorker } from "../service";
import type { RevenueCatGateway } from "../types";

const logger = { error() {}, info() {}, warn() {} };
const config = createTestConfig({ revenueCatAllowedAppIds: ["app-placeholder"], revenueCatAllowedProductIds: ["monthly-placeholder"], revenueCatEnabled: true, revenueCatEntitlementLookupKey: "premium-placeholder", revenueCatPrimaryAppId: "app-placeholder", revenueCatWebhookMaxAttempts: 2 });
const gateway = (fails = false): RevenueCatGateway => ({
  async deleteCustomer() {},
  async entitlement() {
    if (fails) throw new Error("provider_unavailable");
    return { accessState: "current", billingWarning: false, expiresAt: new Date(Date.now() + 60_000), hasPremiumAccess: true, productIdentifier: "monthly-placeholder", verifiedAt: new Date() };
  },
  isConfigured: () => true,
});

describe("BillingService", () => {
  test("deduplicates webhooks, records transfers, and handles terminal refunds", async () => {
    const repository = new InMemoryBillingRepository();
    const service = new BillingService({ config, gateway: gateway(), logger, repository });
    const destinationCustomer = await repository.getOrCreateCustomer("transferred-user-placeholder");
    const event = { app_id: "app-placeholder", app_user_id: "source-customer", environment: "SANDBOX" as const, id: "event-placeholder", product_id: "monthly-placeholder", transferred_from: ["old-alias"], transferred_to: [destinationCustomer], type: "TRANSFER" };
    expect((await service.receiveWebhook(event)).duplicate).toBe(false);
    expect((await service.receiveWebhook(event)).duplicate).toBe(true);
    const pending = await repository.claimWebhook(new Date(), 3);
    await service.processWebhook(pending!);
    expect(await repository.findUserIdByCustomerId("old-alias")).toBe("transferred-user-placeholder");

    await service.processWebhook({ attempts: 1, customerId: destinationCustomer, eventId: "refund-placeholder", eventType: "REFUND", payload: { product_id: "monthly-placeholder" } });
    const refunded = await repository.effectiveEntitlement(destinationCustomer, "premium-placeholder", new Date());
    expect(refunded.accessState).toBe("refunded");
    expect(refunded.hasPremiumAccess).toBe(false);
  });

  test("manual grants override provider snapshots and can be revoked", async () => {
    const repository = new InMemoryBillingRepository();
    const service = new BillingService({ config, gateway: gateway(), logger, repository });
    const customerId = await repository.getOrCreateCustomer("user-placeholder");
    const grantId = await repository.grant({ adminId: "admin-placeholder", customerId, expiresAt: null, reason: "Support resolution" });
    expect((await service.bootstrap("user-placeholder")).entitlement.source).toBe("manual");
    expect(await repository.revokeGrant(grantId, new Date())).toBe(true);
    expect((await service.bootstrap("user-placeholder")).entitlement.hasPremiumAccess).toBe(false);
  });

  test("fails closed when a provider snapshot is stale", async () => {
    const repository = new InMemoryBillingRepository();
    const service = new BillingService({ config: { ...config, revenueCatEntitlementMaxAgeSeconds: 60 }, gateway: gateway(), logger, repository });
    const customerId = await repository.getOrCreateCustomer("stale-user-placeholder");
    await repository.saveSnapshot(customerId, {
      accessState: "current",
      billingWarning: false,
      expiresAt: new Date(Date.now() + 3_600_000),
      hasPremiumAccess: true,
      identifier: "premium-placeholder",
      isStale: false,
      plan: "premium",
      productIdentifier: "monthly-placeholder",
      source: "revenuecat",
      verifiedAt: new Date(Date.now() - 61_000),
    });
    expect((await service.bootstrap("stale-user-placeholder")).entitlement).toMatchObject({
      accessState: "stale",
      hasPremiumAccess: false,
      isStale: true,
      plan: "free",
    });
  });

  test("retries failed webhook work and dead-letters at the configured cap", async () => {
    const repository = new InMemoryBillingRepository();
    const service = new BillingService({ config, gateway: gateway(true), logger, repository });
    const worker = new RevenueCatWebhookWorker(service, repository, config, logger);
    await service.receiveWebhook({ app_id: "app-placeholder", app_user_id: "customer-placeholder", environment: "SANDBOX", id: "failure-placeholder", product_id: "monthly-placeholder", type: "RENEWAL" });
    const start = new Date();
    expect(await worker.processNext(start)).toBe(true);
    expect(await worker.processNext(new Date(start.getTime() + 31_000))).toBe(true);
    expect(await worker.processNext(new Date(start.getTime() + 90_000))).toBe(false);
  });
});
