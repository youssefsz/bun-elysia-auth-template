# Feature modules

- **Auth** owns local credentials, provider verification and linking, sessions, Apple token exchange, encrypted refresh tokens, and post-authentication hooks.
- **Account** owns generic account reads, optimistic updates, export composition, and deletion entry points.
- **Privacy** owns export contributors, deletion coordination, durable external cleanup, HMAC deletion receipts, login history, and IP hashing.
- **Billing** owns the optional RevenueCat customer and single-entitlement lifecycle. It does not implement application usage accounting.
- **Admin** owns separate administrator identities, RBAC, sessions, privileged mutations, and audit history.
- **Telemetry** owns the optional strict public event catalog and anonymous installation linking.
- **Analytics** owns optional daily aggregates, lease and watermark state, freshness, and admin readouts.

Modules can depend on stable shared infrastructure and explicit interfaces. They do not import another module's Drizzle implementation. Cross-module export and cleanup behavior is registered through extension interfaces during application composition.
