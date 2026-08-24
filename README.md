# Bun Elysia platform template

A backend-only platform foundation built with Bun, Elysia, TypeScript, PostgreSQL, Drizzle, Zod, `jose`, and UUID v7.

The base API provides email/password, Google, and Apple authentication; cookie and bearer sessions; account export and deletion; exact-origin browser protection; request IDs; structured errors; rate limits; and memory-backed unit tests. Admin/RBAC, RevenueCat entitlements, telemetry, and analytics are independent opt-in modules.

## Start locally

Requirements are Bun and PostgreSQL.

```bash
bun install
cp .env.example .env
bun run db:migrate
bun run dev
```

The development defaults serve the API at `http://localhost:3000`. PostgreSQL is mandatory in production. Memory repositories are used only when the database URL is absent in development or an explicit unit-test run.

## Module layout

Every HTTP feature follows the same ownership rules. A file exists only when that responsibility applies:

```text
src/modules/<feature>/
  routes.ts       HTTP transport and Elysia composition
  schemas.ts      HTTP request validation, never database tables
  service.ts      Business rules and workers
  repository.ts   Memory and PostgreSQL persistence adapters
  types.ts        Feature-owned contracts
  tests/          Feature-local unit and contract tests
```

Modules without their own public route omit `routes.ts`. Read-only routes with no request body omit `schemas.ts`. Cross-feature application tests live under `src/test` or `src/app.test.ts`; focused tests stay inside the owning module.

Shared HTTP, logging, IDs, workers, and database transaction infrastructure lives under `src/core`. Physical Drizzle tables are intentionally centralized under `src/db/schema`, with generated SQL and snapshots under `src/db/migrations`. A feature owns its table definitions logically, but database artifacts stay centralized so Drizzle Kit sees one canonical schema graph and generates reliable snapshots.

`src/composition` contains the narrow wiring that must join more than one feature, such as the shared account and authentication transaction boundary. Feature modules do not own that cross-feature code.

## Optional modules

All optional flags default to `false`.

- `ADMIN_ENABLED` adds separate administrator identities, sessions, RBAC, audit, and operations routes. It requires PostgreSQL.
- `REVENUECAT_ENABLED` adds one configurable premium entitlement, REST reconciliation, webhook processing, and external cleanup. It requires PostgreSQL and all documented RevenueCat credentials.
- `TELEMETRY_ENABLED` adds strict, privacy-limited event batch ingestion.
- `ANALYTICS_ENABLED` adds durable aggregate recomputation and admin analytics routes. It requires admin.

Disabled modules register no routes and start no workers. See [.env.example](./.env.example), the generated [configuration reference](./docs/configuration.md), and each [module note](./docs/modules).

## Database workflow

Change table definitions only in `src/db/schema`, then generate migration SQL and snapshots together:

```bash
bun run db:generate -- --name meaningful_change
```

Review both the SQL file and `src/db/migrations/meta/*_snapshot.json`. Never hand-author a transactional Drizzle migration without updating its journal and snapshot. Online `CREATE INDEX CONCURRENTLY` statements are the sole exception and live in `src/db/online-migrations`; `bun run db:migrate` applies generated migrations first and online migrations second.

Database tests never use the development database. Copy `.env.test.example` to `.env.test`, then the runner creates, migrates, tests, terminates sessions for, and drops a random database.

## Verification

```bash
bun run typecheck
bun run test:unit
bun run test:database
bun run test:config
bun run docs:lint
bun run docs:markdown
bun run docs:routes
git diff --check
```

`test:unit` clears `DATABASE_URL` at the process boundary. `test:database` reads only `TEST_DATABASE_ADMIN_URL` and refuses hosts outside `TEST_DATABASE_ALLOWED_HOSTS`.

## API and operations

- [OpenAPI document](./docs/api/openapi.yaml)
- [API conventions](./docs/api/conventions.md)
- [Error contract](./docs/api/errors.md)
- [Operations guide](./OPERATIONS.md)

## License

MIT. See [LICENSE](./LICENSE).
