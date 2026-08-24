export const entitlementAccessStates = [
  "current", "stale", "grace_period", "billing_retry", "refunded",
  "revoked", "paused", "inactive",
] as const;
export type EntitlementAccessState = (typeof entitlementAccessStates)[number];

export interface EntitlementSnapshot {
  accessState: EntitlementAccessState;
  billingWarning: boolean;
  expiresAt: Date | null;
  hasPremiumAccess: boolean;
  identifier: string;
  isStale: boolean;
  plan: "free" | "premium";
  productIdentifier: string | null;
  source: "manual" | "none" | "revenuecat";
  verifiedAt: Date;
}

export interface NormalizedRevenueCatEntitlement {
  accessState: Exclude<EntitlementAccessState, "stale" | "refunded" | "revoked">;
  billingWarning: boolean;
  expiresAt: Date | null;
  hasPremiumAccess: boolean;
  productIdentifier: string | null;
  verifiedAt: Date;
}

export class RevenueCatProviderError extends Error {
  constructor(
    public readonly kind: "configuration" | "invalid_response" | "unavailable",
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "RevenueCatProviderError";
  }
}

export interface RevenueCatGateway {
  deleteCustomer(customerId: string): Promise<void>;
  isConfigured(): boolean;
  entitlement(customerId: string): Promise<NormalizedRevenueCatEntitlement | null>;
}
