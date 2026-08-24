import { z } from "zod";
import type { AppConfig } from "@/config/env";
import {
  RevenueCatProviderError,
  type NormalizedRevenueCatEntitlement,
  type RevenueCatGateway,
} from "./types";

const productSchema = z.object({
  app_id: z.string(),
  id: z.string().min(1),
  store_identifier: z.string().min(1),
}).passthrough();

const entitlementSchema = z.object({
  lookup_key: z.string(),
  products: z.object({
    items: z.array(productSchema),
    next_page: z.string().nullable().optional(),
  }).passthrough().optional(),
  project_id: z.string(),
}).passthrough();

const subscriptionSchema = z.object({
  current_period_ends_at: z.number().int().nullable(),
  ends_at: z.number().int().nullable(),
  entitlements: z.object({ items: z.array(entitlementSchema) }).passthrough(),
  environment: z.enum(["sandbox", "production"]),
  gives_access: z.boolean(),
  id: z.string(),
  pending_payment: z.boolean(),
  product_id: z.string(),
  status: z.string(),
}).passthrough();

const listSchema = z.object({
  items: z.array(subscriptionSchema),
  next_page: z.string().nullable().optional(),
}).passthrough();

type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type Subscription = z.infer<typeof subscriptionSchema>;

const stateFor = (subscription: Subscription): NormalizedRevenueCatEntitlement["accessState"] => {
  if (subscription.pending_payment) return "billing_retry";
  switch (subscription.status) {
    case "active": return subscription.gives_access ? "current" : "inactive";
    case "in_grace_period": return "grace_period";
    case "in_billing_retry": return "billing_retry";
    case "paused": return "paused";
    default: return "inactive";
  }
};

export class RevenueCatRestV2Gateway implements RevenueCatGateway {
  constructor(
    private readonly config: AppConfig,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  isConfigured() {
    return Boolean(this.config.revenueCatEnabled && this.config.revenueCatRestV2Key &&
      this.config.revenueCatProjectId && this.config.revenueCatPrimaryAppId);
  }

  async entitlement(customerId: string) {
    const environment = this.config.revenueCatExpectedEnvironment.toLowerCase();
    const base = `/projects/${encodeURIComponent(this.config.revenueCatProjectId!)}`;
    let path: string | null = `${base}/customers/${encodeURIComponent(customerId)}/subscriptions?environment=${environment}&limit=100`;
    const subscriptions: Subscription[] = [];
    for (let page = 0; path && page < 10; page += 1) {
      const response = await this.request(path);
      if (response.status === 404) return null;
      if (!response.ok) throw this.responseError(response.status);
      const body = await this.decode(response, listSchema);
      subscriptions.push(...body.items);
      path = body.next_page ? (body.next_page.startsWith("http") ? new URL(body.next_page).pathname + new URL(body.next_page).search : body.next_page) : null;
    }
    if (path) throw new RevenueCatProviderError("invalid_response", "RevenueCat pagination exceeded 10 pages.");

    const allowedApps = new Set([this.config.revenueCatPrimaryAppId!, ...this.config.revenueCatAllowedAppIds]);
    const productCache = new Map<string, Promise<z.infer<typeof productSchema>>>();
    const matches = (await Promise.all(subscriptions.map(async (subscription) => {
      const entitlement = subscription.entitlements.items.find((item) =>
        item.lookup_key === this.config.revenueCatEntitlementLookupKey &&
        item.project_id === this.config.revenueCatProjectId);
      if (!entitlement) return null;
      const product = entitlement.products?.items.find((item) => item.id === subscription.product_id)
        ?? await this.product(subscription.product_id, productCache);
      if (!product || !allowedApps.has(product.app_id) ||
        !this.config.revenueCatAllowedProductIds.includes(product.store_identifier)) return null;
      return { productIdentifier: product.store_identifier, subscription };
    }))).filter((match): match is { productIdentifier: string; subscription: Subscription } => match !== null).sort((left, right) =>
      (right.subscription.ends_at ?? right.subscription.current_period_ends_at ?? 0) -
      (left.subscription.ends_at ?? left.subscription.current_period_ends_at ?? 0));

    const match = matches[0];
    if (!match) return null;
    const accessState = stateFor(match.subscription);
    const hasPremiumAccess = ["current", "grace_period", "billing_retry"].includes(accessState) && match.subscription.gives_access;
    const expiresAtMs = match.subscription.ends_at ?? match.subscription.current_period_ends_at;
    return {
      accessState,
      billingWarning: accessState === "grace_period" || accessState === "billing_retry",
      expiresAt: expiresAtMs === null ? null : new Date(expiresAtMs),
      hasPremiumAccess,
      productIdentifier: match.productIdentifier,
      verifiedAt: new Date(),
    } satisfies NormalizedRevenueCatEntitlement;
  }

  async deleteCustomer(customerId: string) {
    const response = await this.request(`/projects/${encodeURIComponent(this.config.revenueCatProjectId!)}/customers/${encodeURIComponent(customerId)}`, "DELETE");
    if (response.status !== 404 && !response.ok) throw this.responseError(response.status);
  }

  private async product(productId: string, cache: Map<string, Promise<z.infer<typeof productSchema>>>) {
    const existing = cache.get(productId);
    if (existing) return existing;
    const pending = this.fetchProduct(productId);
    cache.set(productId, pending);
    return pending;
  }

  private async fetchProduct(productId: string) {
    const response = await this.request(`/projects/${encodeURIComponent(this.config.revenueCatProjectId!)}/products/${encodeURIComponent(productId)}`);
    if (!response.ok) throw this.responseError(response.status);
    return this.decode(response, productSchema);
  }

  private async decode<T extends z.ZodTypeAny>(response: Response, schema: T): Promise<z.infer<T>> {
    let body: unknown;
    try { body = await response.json(); } catch (error) {
      throw new RevenueCatProviderError("invalid_response", "RevenueCat returned invalid JSON.", { cause: error });
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new RevenueCatProviderError("invalid_response", "RevenueCat returned an unexpected response shape.", { cause: parsed.error });
    return parsed.data;
  }

  private responseError(status: number) {
    return new RevenueCatProviderError(status === 401 || status === 403 ? "configuration" : "unavailable", `RevenueCat REST v2 returned ${status}.`);
  }

  private async request(path: string, method: "DELETE" | "GET" = "GET") {
    let lastResponse: Response | undefined;
    for (let attempt = 1; attempt <= this.config.revenueCatRequestMaxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.revenueCatRequestTimeoutMs);
      try {
        const response = await this.fetcher(`${this.config.revenueCatApiBaseUrl}${path}`, {
          headers: { authorization: `Bearer ${this.config.revenueCatRestV2Key}`, "content-type": "application/json" },
          method,
          signal: controller.signal,
        });
        lastResponse = response;
        if (response.status !== 429 && response.status < 500) return response;
        if (attempt < this.config.revenueCatRequestMaxAttempts) {
          const retryAfterSeconds = Number(response.headers.get("retry-after") ?? 0);
          await new Promise((resolve) => setTimeout(resolve, retryAfterSeconds > 0
            ? Math.min(retryAfterSeconds * 1_000, 5_000)
            : Math.min(250 * 2 ** (attempt - 1), 1_000)));
        }
      } catch (error) {
        if (attempt === this.config.revenueCatRequestMaxAttempts) {
          throw new RevenueCatProviderError("unavailable", "RevenueCat request failed before a response.", { cause: error });
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(250 * 2 ** (attempt - 1), 1_000)));
      } finally { clearTimeout(timeout); }
    }
    if (lastResponse) return lastResponse;
    throw new RevenueCatProviderError("unavailable", "RevenueCat request failed before a response.");
  }
}
