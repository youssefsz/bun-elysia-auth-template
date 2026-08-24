# Billing module

RevenueCat is disabled by default. When enabled, the REST v2 key must be scoped to the configured project and permit reading customers and subscriptions. External account deletion also requires permission to delete that project's customers. Use the narrowest key that supports those operations; never use a client SDK key.

The webhook sender must provide the exact configured `Authorization` value and `X-RevenueCat-Webhook-Signature` in `t=<unix-seconds>,v1=<hex-hmac>` form. The HMAC covers `<timestamp>.` followed by the unchanged raw request bytes. The server checks the replay window, app allowlist, product allowlist, and expected environment before durable deduplication.

The module models one premium entitlement. It keeps server-owned customer IDs, aliases, transfers, terminal refunds and revocations, manual grants, immutable history, repair reconciliation, retries, and dead letters. Public responses never expose provider payloads or credentials.
