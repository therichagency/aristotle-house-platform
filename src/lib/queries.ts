import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { D } from "./money";

export async function pipelineRows() {
  const rows = await db.select({ o: schema.opportunities, a: schema.accounts, owner: schema.users })
    .from(schema.opportunities)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId))
    .leftJoin(schema.users, eq(schema.users.id, schema.opportunities.ownerId))
    .orderBy(desc(schema.opportunities.updatedAt));
  const now = Date.now();
  return rows.map((r) => {
    const open = !["won", "lost"].includes(r.o.stageKey);
    const overdue = !!(r.o.nextActionDue && new Date(r.o.nextActionDue + "T23:59:59").getTime() < now);
    const quiet = now - new Date(r.o.lastActivityAt).getTime() > 14 * 864e5;
    return { ...r, stalled: open && (overdue || quiet), overdue: open && overdue, noNextAction: open && !r.o.nextAction,
      weighted: D(r.o.value).mul(r.o.probability).div(100).toFixed(2) };
  });
}

export async function usersById(ids: (string | null | undefined)[]) {
  const clean = [...new Set(ids.filter(Boolean))] as string[];
  if (!clean.length) return new Map<string, typeof schema.users.$inferSelect>();
  const rows = await db.select().from(schema.users).where(inArray(schema.users.id, clean));
  return new Map(rows.map((r) => [r.id, r]));
}
