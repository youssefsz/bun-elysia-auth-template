if (Bun.env.DATABASE_URL) {
  throw new Error("Unit tests must start with DATABASE_URL unset.");
}

if (Bun.env.RUN_DATABASE_TESTS !== "false") {
  throw new Error("Unit tests must explicitly set RUN_DATABASE_TESTS=false.");
}
