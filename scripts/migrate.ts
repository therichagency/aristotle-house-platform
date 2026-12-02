import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

async function main() {
  const url = process.env.DATABASE_URL ?? "postgres://ah:ah@localhost:5432/aristotle";
  const pool = new Pool({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  console.log("Migrations applied");
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
