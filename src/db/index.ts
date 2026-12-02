import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pool?: Pool };

const connectionString = process.env.DATABASE_URL ?? "postgres://ah:ah@localhost:5432/aristotle";

export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString,
    max: process.env.VERCEL ? 5 : 10,
    ssl: connectionString.includes("localhost") ? undefined : { rejectUnauthorized: false },
  });
if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

// numeric columns come back as strings, which is what we want for decimal maths
export const db = drizzle(pool, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };
