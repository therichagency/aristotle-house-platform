import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/** Atomic document numbering, e.g. AH-P-0007. Runs inside the caller's transaction. */
export async function nextNumber(tx: Tx, key: string, prefix: string) {
  const res = await tx.execute(sql`
    insert into counters (key, value) values (${key}, 1)
    on conflict (key) do update set value = counters.value + 1
    returning value`);
  const v = Number((res.rows[0] as { value: number }).value);
  return `${prefix}${String(v).padStart(4, "0")}`;
}
