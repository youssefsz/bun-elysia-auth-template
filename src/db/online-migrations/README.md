# Online migrations

This directory is intentionally empty of SQL in the base template.

Put only PostgreSQL operations that cannot run inside Drizzle's migration transaction here, such as a justified `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. Keep ordinary tables, columns, constraints, and indexes in `src/db/schema` and generate them with Drizzle Kit.
