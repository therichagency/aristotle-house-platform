import { Pool } from "pg";
async function main() {
  const url = process.env.DATABASE_URL ?? "postgres://ah:ah@localhost:5432/aristotle";
  if (!url.includes("localhost") && process.env.ALLOW_REMOTE_RESET !== "yes") {
    throw new Error("Refusing to reset a non-local database. Set ALLOW_REMOTE_RESET=yes to override.");
  }
  const pool = new Pool({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  console.log("Database cleared");
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
