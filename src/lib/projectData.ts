import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { D } from "./money";

export async function projectBundle(id: string) {
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, id));
  const [tasks, milestones, events, members, lines, contacts] = await Promise.all([
    db.select().from(schema.tasks).where(eq(schema.tasks.projectId, id)).orderBy(asc(schema.tasks.dueDate), asc(schema.tasks.sort)),
    db.select().from(schema.milestones).where(eq(schema.milestones.projectId, id)).orderBy(asc(schema.milestones.date)),
    db.select().from(schema.projectEvents).where(eq(schema.projectEvents.projectId, id)).orderBy(asc(schema.projectEvents.startAt)),
    db.select({ m: schema.projectMembers, u: schema.users }).from(schema.projectMembers).innerJoin(schema.users, eq(schema.users.id, schema.projectMembers.userId)).where(eq(schema.projectMembers.projectId, id)),
    db.select().from(schema.projectBudgetLines).where(eq(schema.projectBudgetLines.projectId, id)).orderBy(asc(schema.projectBudgetLines.sort)),
    db.select({ c: schema.contacts }).from(schema.projectContacts).innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId)).where(eq(schema.projectContacts.projectId, id)),
  ]);
  const sum = (f: (l: (typeof lines)[number]) => string) => lines.reduce((a, l) => a.add(D(f(l))), D(0));
  const sell = sum((l) => l.baselineSell); const baseCost = sum((l) => l.baselineCost);
  const forecast = sum((l) => l.forecastCost); const committed = sum((l) => l.committedCost); const actual = sum((l) => l.actualCost);
  const pct = (gp: ReturnType<typeof D>) => (sell.isZero() ? "0.00" : gp.div(sell).mul(100).toFixed(2));
  const budget = { sell: sell.toFixed(2), baseCost: baseCost.toFixed(2), forecast: forecast.toFixed(2), committed: committed.toFixed(2), actual: actual.toFixed(2),
    quotedGp: sell.sub(baseCost).toFixed(2), quotedMargin: pct(sell.sub(baseCost)), forecastGp: sell.sub(forecast).toFixed(2), forecastMargin: pct(sell.sub(forecast)) };
  return { p, tasks, milestones, events, members, lines, contacts, budget };
}

export const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
