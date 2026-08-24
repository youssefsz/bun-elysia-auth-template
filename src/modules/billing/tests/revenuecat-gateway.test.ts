import { describe, expect, test } from "bun:test";
import { createTestConfig } from "@/test/config";
import { RevenueCatRestV2Gateway } from "../revenuecat-gateway";

const config = createTestConfig({
  revenueCatAllowedAppIds: ["app-placeholder"],
  revenueCatAllowedProductIds: ["monthly-placeholder"],
  revenueCatEnabled: true,
  revenueCatEntitlementLookupKey: "premium-placeholder",
  revenueCatPrimaryAppId: "app-placeholder",
  revenueCatProjectId: "project-placeholder",
  revenueCatRequestMaxAttempts: 2,
  revenueCatRequestTimeoutMs: 100,
  revenueCatRestV2Key: "secret-placeholder",
});
const subscription = (appId = "app-placeholder") => ({ current_period_ends_at: Date.now() + 60_000, ends_at: null, entitlements: { items: [{ lookup_key: "premium-placeholder", products: { items: [{ app_id: appId, id: "product-resource", store_identifier: "monthly-placeholder" }] }, project_id: "project-placeholder" }] }, environment: "sandbox", gives_access: true, id: "subscription-resource", pending_payment: false, product_id: "product-resource", status: "active" });

describe("RevenueCat REST v2 gateway", () => {
  test("uses bearer auth, follows pagination, and filters app/product mappings", async () => {
    const requests: RequestInit[] = [];
    let page = 0;
    const gateway = new RevenueCatRestV2Gateway(config, async (_url, init) => {
      requests.push(init ?? {});
      page += 1;
      return Response.json(page === 1 ? { items: [], next_page: "/next" } : { items: [subscription()], next_page: null });
    });
    const result = await gateway.entitlement("rc_customer");
    expect(result?.hasPremiumAccess).toBe(true);
    expect(requests).toHaveLength(2);
    expect((requests[0]!.headers as Record<string, string>).authorization).toBe("Bearer secret-placeholder");

    const mismatch = new RevenueCatRestV2Gateway(config, async () => Response.json({ items: [subscription("unexpected-app")], next_page: null }));
    expect(await mismatch.entitlement("rc_customer")).toBeNull();
  });

  test("retries transient responses and rejects malformed payloads", async () => {
    let attempts = 0;
    const retrying = new RevenueCatRestV2Gateway(config, async () => ++attempts === 1 ? new Response(null, { status: 503 }) : Response.json({ items: [], next_page: null }));
    expect(await retrying.entitlement("rc_customer")).toBeNull();
    expect(attempts).toBe(2);
    const malformed = new RevenueCatRestV2Gateway(config, async () => Response.json({ wrong: true }));
    await expect(malformed.entitlement("rc_customer")).rejects.toMatchObject({ kind: "invalid_response" });
  });

  test("fetches missing product resources and enforces request timeouts", async () => {
    const withoutEmbeddedProduct = subscription();
    withoutEmbeddedProduct.entitlements.items[0]!.products = undefined as never;
    const requested: string[] = [];
    const gateway = new RevenueCatRestV2Gateway(config, async (url) => {
      requested.push(String(url));
      return requested.length === 1
        ? Response.json({ items: [withoutEmbeddedProduct], next_page: null })
        : Response.json({ app_id: "app-placeholder", id: "product-resource", store_identifier: "monthly-placeholder" });
    });
    expect((await gateway.entitlement("rc_customer"))?.hasPremiumAccess).toBe(true);
    expect(requested[1]).toEndWith("/projects/project-placeholder/products/product-resource");

    const timeoutConfig = { ...config, revenueCatRequestMaxAttempts: 1, revenueCatRequestTimeoutMs: 10 };
    const timingOut = new RevenueCatRestV2Gateway(timeoutConfig, async (_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    await expect(timingOut.entitlement("rc_customer")).rejects.toMatchObject({ kind: "unavailable" });
  });
});
