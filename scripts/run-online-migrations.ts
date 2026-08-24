import postgres from "postgres";

const databaseUrl = Bun.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for online migrations.");
const sql = postgres(databaseUrl, { max: 1 });
try {
  const files = [...new Bun.Glob("*.sql").scanSync({ cwd: new URL("../src/db/online-migrations", import.meta.url).pathname })].sort();
  for (const file of files) {
    const statement = await Bun.file(new URL(`../src/db/online-migrations/${file}`, import.meta.url)).text();
    if (statement.trim()) await sql.unsafe(statement);
  }
} finally {
  await sql.end({ timeout: 5 });
}
