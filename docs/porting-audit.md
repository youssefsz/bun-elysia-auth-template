# Reference porting audit

The committed mobile backend remained available as a read-only source branch during the port. Files were inspected with `git show`; the old tree was not merged or copied wholesale. The upstream authentication template remained the base history.

| Reusable behavior | Reference files inspected | Template destination | Treatment |
| --- | --- | --- | --- |
| Request IDs, body limits, CORS, and shutdown | `src/app.ts`, `src/index.ts`, `src/utils/http.ts`, `src/utils/logger.ts` | `src/app.ts`, `src/index.ts`, `src/core/http`, `src/core/logging` | Ported and generalized |
| Transaction retries and optimistic account updates | `src/core/database/repositories.ts`, `src/services/account-service/account.service.ts` | `src/composition/repositories.ts`, `src/modules/account` | Ported, then split by feature |
| Apple nonce checks, code exchange, token encryption, replacement, and revocation | `src/core/auth/apple-oauth-client.ts`, `src/core/auth/apple-token-verifier.ts`, `src/core/auth/token-vault.ts`, `src/services/auth-service/auth.service.ts` | `src/modules/auth/providers`, `src/modules/auth/service.ts`, `src/modules/privacy` | Ported with provider interfaces |
| Transactional local deletion and durable external cleanup | `src/services/account-service/account-deletion-cleanup-worker.ts`, `src/core/database/account-deletion-cleanup-repository.ts` | `src/modules/privacy` | Ported with registrable cleanup handlers |
| RevenueCat REST, webhooks, repair, transfers, and entitlement history | `src/core/database/subscription-repository.ts`, `src/services/subscription-service/revenuecat-gateway.ts`, `src/services/subscription-service/revenuecat-webhook-worker.ts`, `src/services/subscription-service/subscription.service.ts` | `src/modules/billing` | Ported as one optional entitlement module |
| Separate admin identities, sessions, RBAC, idempotency, and audit | `src/api/v1/admin/admin.routes.ts`, `src/db/schema/admin.ts`, `src/services/admin-service/admin.service.ts` | `src/modules/admin`, `src/db/schema/admin.ts` | Ported with generic permissions and role names |
| Strict telemetry batches and installation linking | `src/app.ts`, `src/db/schema/analytics.ts`, `src/services/admin-service/admin-analytics.service.ts` | `src/modules/telemetry`, `src/db/schema/telemetry.ts` | Extracted into a separate optional public module |
| Analytics leases, watermarks, correction windows, and freshness | `src/services/admin-service/analytics-worker.ts`, `src/services/admin-service/admin-analytics.service.ts` | `src/modules/analytics` | Ported with generic aggregate groups |
| Isolated PostgreSQL test lifecycle | `scripts/test-isolated-database.ts` | `scripts/test-isolated-database.ts` | Ported with production-target refusal checks |
| Online migration runner and route documentation parity | `scripts/run-online-migrations.ts`, `scripts/verify-openapi-routes.ts` | `scripts/run-online-migrations.ts`, `scripts/route-manifest.ts`, `scripts/verify-openapi-routes.ts` | Ported and adapted to generated documentation |

Mobile-domain resources, media processing, client purchase UI, product-specific profiles, and application usage accounting were excluded. Feature flags, generic names, module composition, configuration ownership checks, and the public one-entitlement contract are template adaptation code written for this repository.
