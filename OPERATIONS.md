# Operations

## Startup and shutdown

Production startup validates the entire enabled configuration before listening. The process waits for admin role seeding and optional bootstrap initialization, then serves health checks at `GET /health`.

On `SIGTERM` or `SIGINT`, workers stop accepting work, the HTTP listener closes, and the PostgreSQL pool receives up to five seconds to close. Compose allows a 30-second stop window and limits local Docker logs to five 10 MiB files.

## Migrations

Run `bun run db:migrate` as a separate deployment step before shifting traffic. The command applies transactional Drizzle migrations and then checks `src/db/online-migrations` for non-transactional PostgreSQL operations. The base template has no online SQL, so the second step currently does nothing.

An online migration is reserved for a command such as `CREATE INDEX CONCURRENTLY`, which PostgreSQL forbids inside a transaction. Every ordinary table, column, constraint, and index change must come from `src/db/schema` through Drizzle Kit. Any future online statement must be idempotent, normally with `IF NOT EXISTS`, because the lightweight runner may execute it again.

Do not generate migrations in a production container. Generate and review SQL plus snapshots during development, then ship both.

## Blue/green deployment

Set `COMPOSE_PROJECT_NAME` and `PUBLIC_API_HOSTNAME` in `.env`. The deployment uses your VPS-wide external `traefik` network and fixed `postgres-server_db_network` database network; both must already exist.

```bash
./deploy.sh
```

The script builds the inactive color, runs migrations, waits for its container health check, and only then stops the old color. On failure it prints the last 50 log lines and leaves the current healthy color running.

## PostgreSQL

Set pool size relative to the number of replicas and the server connection budget. `DATABASE_POOL_IDLE_TIMEOUT_SECONDS` is expressed in seconds. PostgreSQL is required in production and for admin, RevenueCat, and analytics.

Database tests are isolated. The test runner refuses unapproved hosts and configured production host/database names, creates a random `mobile_backend_starter_<uuid>_test` database, and drops it in `finally`.

## Worker recovery

RevenueCat webhooks and external account-deletion cleanup use durable pending, retry, and dead-letter states. Analytics uses a renewable PostgreSQL lease and a UTC watermark. Inspect the admin operations and analytics endpoints for failure counts and freshness. Restarting the service resumes durable work; it does not require replaying successful items.
