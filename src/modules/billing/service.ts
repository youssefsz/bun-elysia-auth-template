import type { AppConfig } from "@/config/env";
import { AppError } from "@/core/http/app-error";
import type { Logger } from "@/core/logging/logger";
import { PollingLoop } from "@/core/workers/polling-loop";
import type { BillingRepository, PendingRevenueCatWebhook } from "./repository";
import type { EntitlementSnapshot, RevenueCatGateway } from "./types";

export class BillingService {
  constructor(private readonly deps: {
    config: AppConfig;
    gateway: RevenueCatGateway;
    logger: Logger;
    repository: BillingRepository;
  }) {}

  async bootstrap(userId: string) {
    const customerId = await this.deps.repository.getOrCreateCustomer(userId);
    const entitlement = await this.current(customerId);
    return this.contract(customerId, entitlement);
  }

  async refresh(userId: string) {
    const customerId = await this.deps.repository.getOrCreateCustomer(userId);
    await this.reconcile(customerId);
    return this.contract(customerId, await this.current(customerId));
  }

  async receiveWebhook(event: {
    aliases?: string[];
    app_id: string;
    app_user_id: string;
    environment: "SANDBOX" | "PRODUCTION";
    id: string;
    product_id?: string;
    transferred_from?: string[];
    transferred_to?: string[];
    type: string;
    [key: string]: unknown;
  }) {
    const allowedApps = new Set([this.deps.config.revenueCatPrimaryAppId!, ...this.deps.config.revenueCatAllowedAppIds]);
    if (!allowedApps.has(event.app_id)) throw new AppError(400, "UNEXPECTED_REVENUECAT_APP", "Webhook app is not allowed.");
    if (event.environment !== this.deps.config.revenueCatExpectedEnvironment) throw new AppError(400, "UNEXPECTED_REVENUECAT_ENVIRONMENT", "Webhook environment is not allowed.");
    if (event.product_id && !this.deps.config.revenueCatAllowedProductIds.includes(event.product_id)) throw new AppError(400, "UNEXPECTED_REVENUECAT_PRODUCT", "Webhook product is not allowed.");
    const receipt = await this.deps.repository.receiveWebhook({
      customerId: event.app_user_id,
      eventId: event.id,
      eventType: event.type,
      payload: event,
    });
    return { accepted: true, duplicate: receipt.duplicate };
  }

  async processWebhook(item: PendingRevenueCatWebhook) {
    const payload = item.payload as Record<string, unknown>;
    const aliases = [
      ...(Array.isArray(payload.aliases) ? payload.aliases : []),
      ...(Array.isArray(payload.transferred_from) ? payload.transferred_from : []),
    ].filter((value): value is string => typeof value === "string");
    const destinations = Array.isArray(payload.transferred_to)
      ? payload.transferred_to.filter((value): value is string => typeof value === "string")
      : [];
    const canonical = destinations[0] ?? item.customerId;
    if (!canonical) throw new Error("Webhook customer ID is missing.");
    for (const alias of aliases) await this.deps.repository.recordAlias(alias, canonical);

    const terminal = item.eventType.toUpperCase() === "REFUND"
      ? "refunded" as const
      : ["EXPIRATION", "REVOKE", "REVOCATION"].includes(item.eventType.toUpperCase())
        ? "revoked" as const
        : null;
    if (terminal) {
      await this.deps.repository.saveSnapshot(canonical, {
        accessState: terminal,
        billingWarning: false,
        expiresAt: null,
        hasPremiumAccess: false,
        identifier: this.deps.config.revenueCatEntitlementLookupKey!,
        isStale: false,
        plan: "free",
        productIdentifier: typeof payload.product_id === "string" ? payload.product_id : null,
        source: "revenuecat",
        verifiedAt: new Date(),
      });
      return;
    }
    await this.reconcile(canonical);
  }

  async reconcile(customerId: string) {
    const normalized = await this.deps.gateway.entitlement(customerId);
    const snapshot: EntitlementSnapshot = normalized
      ? {
          ...normalized,
          identifier: this.deps.config.revenueCatEntitlementLookupKey!,
          isStale: false,
          plan: normalized.hasPremiumAccess ? "premium" : "free",
          source: "revenuecat",
        }
      : {
          accessState: "inactive",
          billingWarning: false,
          expiresAt: null,
          hasPremiumAccess: false,
          identifier: this.deps.config.revenueCatEntitlementLookupKey!,
          isStale: false,
          plan: "free",
          productIdentifier: null,
          source: "none",
          verifiedAt: new Date(),
        };
    await this.deps.repository.saveSnapshot(customerId, snapshot);
  }

  async deleteExternalCustomer(customerId: string) {
    await this.deps.gateway.deleteCustomer(customerId);
  }

  async repairStale() {
    const before = new Date(Date.now() - this.deps.config.revenueCatEntitlementMaxAgeSeconds * 1_000);
    const customerIds = await this.deps.repository.listCustomersNeedingRepair(before, this.deps.config.revenueCatRepairBatchSize);
    for (const customerId of customerIds) {
      try { await this.reconcile(customerId); }
      catch (error) { this.deps.logger.warn("revenuecat.repair_failed", { customerId, code: error instanceof Error ? error.name : "unknown" }); }
    }
    return customerIds.length;
  }

  private async current(customerId: string) {
    const now = new Date();
    const snapshot = await this.deps.repository.effectiveEntitlement(
      customerId,
      this.deps.config.revenueCatEntitlementLookupKey!,
      now,
    );
    if (snapshot.source !== "manual" && now.getTime() - snapshot.verifiedAt.getTime() > this.deps.config.revenueCatEntitlementMaxAgeSeconds * 1_000) {
      return { ...snapshot, accessState: "stale" as const, hasPremiumAccess: false, isStale: true, plan: "free" as const };
    }
    return snapshot;
  }

  private contract(customerId: string, entitlement: EntitlementSnapshot) {
    return {
      customerId,
      entitlement,
      providerConfigured: this.deps.gateway.isConfigured(),
      schemaVersion: 1,
    };
  }
}

export class RevenueCatRepairWorker {
  private readonly loop: PollingLoop;
  constructor(private readonly service: BillingService, private readonly config: AppConfig, private readonly logger: Logger) {
    this.loop = new PollingLoop(
      () => this.tick(),
      (error) => this.logger.error("revenuecat.repair_loop_failed", { code: error instanceof Error ? error.name : "unknown" }),
    );
  }
  start() { this.loop.start(); }
  isRunning() { return this.loop.isRunning(); }
  stop() { return this.loop.stop(); }
  private async tick() {
    try { await this.service.repairStale(); }
    catch (error) { this.logger.error("revenuecat.repair_worker_failed", { code: error instanceof Error ? error.name : "unknown" }); }
    return this.config.revenueCatRepairIntervalSeconds * 1_000;
  }
}

export class RevenueCatWebhookWorker {
  private readonly loop: PollingLoop;
  constructor(private readonly service: BillingService, private readonly repository: BillingRepository, private readonly config: AppConfig, private readonly logger: Logger) {
    this.loop = new PollingLoop(
      async () => await this.processNext() ? 0 : 1_000,
      (error) => this.logger.error("revenuecat.webhook_worker_failed", { code: error instanceof Error ? error.name : "unknown" }),
    );
  }
  start() { this.loop.start(); }
  isRunning() { return this.loop.isRunning(); }
  wake() { this.loop.wake(); }
  stop() { return this.loop.stop(); }
  async processNext(now = new Date()) {
    const item = await this.repository.claimWebhook(now, this.config.revenueCatWebhookMaxAttempts, this.config.revenueCatWebhookProcessingTimeoutSeconds);
    if (!item) return false;
    try {
      await this.service.processWebhook(item);
      await this.repository.completeWebhook(item.eventId);
    } catch (error) {
      const state = await this.repository.failWebhook(item.eventId, now, this.config.revenueCatWebhookMaxAttempts, error instanceof Error ? error.name : "unknown");
      this.logger.error("revenuecat.webhook_processing_failed", { eventId: item.eventId, state });
    }
    return true;
  }
}
