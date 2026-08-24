import postgres from "postgres";

const adminUrl = Bun.env.TEST_DATABASE_ADMIN_URL;
if (!adminUrl) throw new Error("TEST_DATABASE_ADMIN_URL is required. Copy .env.test.example to .env.test or export it for this command.");

const parsed = new URL(adminUrl);
const allowedHosts = new Set((Bun.env.TEST_DATABASE_ALLOWED_HOSTS ?? "localhost,127.0.0.1").split(",").map((value) => value.trim()).filter(Boolean));
const productionHost = Bun.env.PRODUCTION_DATABASE_HOST?.trim();
const productionName = Bun.env.PRODUCTION_DATABASE_NAME?.trim();
if (!allowedHosts.has(parsed.hostname) || (productionHost && parsed.hostname === productionHost) || (productionName && parsed.pathname.slice(1) === productionName)) {
  throw new Error("Refusing to create a test database on a host or database not explicitly marked safe.");
}

const databaseName = `mobile_backend_starter_${crypto.randomUUID().replaceAll("-", "")}_test`;
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${databaseName}`;
const admin = postgres(adminUrl, { max: 1 });

const run = async (command: string[], environment: Record<string, string>) => {
  const child = Bun.spawn(command, { env: environment, stderr: "inherit", stdin: "inherit", stdout: "inherit" });
  const exitCode = await child.exited;
  if (exitCode !== 0) throw new Error(`${command.join(" ")} exited with ${exitCode}.`);
};

try {
  await admin.unsafe(`CREATE DATABASE "${databaseName}"`);
  const environment = {
    ...process.env,
    DATABASE_URL: databaseUrl.toString(),
    NODE_ENV: "test",
    RUN_DATABASE_TESTS: "true",
    TEST_DATABASE_NAME: databaseName,
  } as Record<string, string>;
  await run(["bunx", "drizzle-kit", "migrate"], environment);
  await run(["bun", "run", "scripts/run-online-migrations.ts"], environment);
  await run(["bun", "test"], environment);
} finally {
  await admin.unsafe("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [databaseName]).catch(() => undefined);
  await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}"`).catch(() => undefined);
  await admin.end({ timeout: 5 });
}
