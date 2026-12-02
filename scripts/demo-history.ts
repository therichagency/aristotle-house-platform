/**
 * A year of fictional closed and open deals plus activity, so the dashboard and sales reports
 * have something to show on a demo install. Idempotent: does nothing if the history is already there.
 */
import { eq, like } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";

type DB = NodePgDatabase<typeof schema>;

let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5);

export async function ensureDemoHistory(db: DB) {
  const existing = await db.select({ id: schema.opportunities.id }).from(schema.opportunities).where(like(schema.opportunities.ref, "AH-O-H%")).limit(1);
  if (existing.length) return;
  const users = await db.select().from(schema.users);
  const by = (e: string) => users.find((u) => u.email === e)?.id;
  const owners = [by("omar@aristotlehouse.demo"), by("leila@aristotlehouse.demo"), by("nadia@aristotlehouse.demo")].filter((x): x is string => !!x);
  if (!owners.length) return;
  const names = [["Nimbus Air", "Aviation"], ["Marea Hotels", "Hospitality"], ["Volt Padel", "Sport"], ["Cedar Bank", "Banking"], ["Kora Fashion", "Retail"], ["Sahra Developments", "Real estate"], ["Lumo Beverages", "Beverages"]];
  const accs = [];
  for (const [name, industry] of names) {
    const [a] = await db.insert(schema.accounts).values({ name, industry, kind: "client", city: pick(["Dubai", "Abu Dhabi", "Riyadh"]), ownerId: pick(owners) }).returning();
    accs.push(a);
  }
  const wins = ["Strongest creative route", "Best value with full production", "Incumbent relationship", "Speed to deliver", "Client approved proposal"];
  const losses = ["Price", "Budget cut or on hold", "Went with incumbent agency", "Timing", "Creative didn't land"];
  const titles = ["Product launch", "Brand pop-up", "Retail activation", "VIP dinner", "Roadshow", "Exhibition stand", "Sponsorship activation", "Opening ceremony", "Ramadan majlis", "Summer festival zone", "Press event", "Fan zone"];
  const sources = ["inbound", "referral", "referral", "tender", "rfp", "outbound"];
  let n = 0;
  const made: string[] = [];
  // 22 closed deals over the last 12 months
  for (let i = 0; i < 22; i++) {
    n++;
    const a = pick(accs);
    const won = rand() < 0.62;
    const closedDays = Math.floor(rand() * 340) + 5;
    const created = closedDays + 20 + Math.floor(rand() * 50);
    const value = String(Math.round((120 + rand() * 1100) * 1000));
    const [o] = await db.insert(schema.opportunities).values({
      ref: `AH-O-H${String(n).padStart(3, "0")}`, title: `${a.name} ${pick(titles).toLowerCase()}`, accountId: a.id, ownerId: pick(owners), stageKey: won ? "won" : "lost",
      source: pick(sources), value, probability: won ? 100 : 0, winLossReason: won ? pick(wins) : pick(losses), forecastMarginPct: String(22 + Math.round(rand() * 14)),
      closedAt: daysAgo(closedDays), createdAt: daysAgo(created), lastActivityAt: daysAgo(closedDays), eventDate: iso(daysAgo(closedDays - 30)), goNoGo: "go",
    }).returning();
    made.push(o.id);
  }
  // 6 open deals expected to close over the next six months, for the forecast
  const stages = ["qualifying", "briefed", "costing", "proposal_sent", "negotiation", "proposal_sent"];
  const probs: Record<string, number> = { qualifying: 20, briefed: 30, costing: 40, proposal_sent: 60, negotiation: 75 };
  for (let i = 0; i < 6; i++) {
    n++;
    const a = pick(accs); const st = stages[i];
    const [o] = await db.insert(schema.opportunities).values({
      ref: `AH-O-H${String(n).padStart(3, "0")}`, title: `${a.name} ${pick(titles).toLowerCase()}`, accountId: a.id, ownerId: pick(owners), stageKey: st, source: pick(sources),
      value: String(Math.round((200 + rand() * 900) * 1000)), probability: probs[st], expectedCloseDate: iso(daysAgo(-(15 + i * 28))), eventDate: iso(daysAgo(-(60 + i * 30))),
      forecastMarginPct: "28", nextAction: pick(["Follow up on proposal", "Book creative workshop", "Confirm budget with procurement", "Send revised costing"]), nextActionDue: iso(daysAgo(-(1 + i))),
      createdAt: daysAgo(30 + i * 9), lastActivityAt: daysAgo(i * 3),
    }).returning();
    made.push(o.id);
  }
  // activity over the last 12 weeks
  const kinds = ["call", "call", "email", "email", "email", "meeting", "note"];
  const bodies = ["Call with marketing lead", "Sent revised costing", "Creative workshop", "Budget check-in", "Shared moodboard", "Venue walk-through", "Procurement questions answered", "Pitch rehearsal"];
  const acts = [];
  for (let i = 0; i < 260; i++) {
    const d = Math.floor(Math.pow(rand(), 1.4) * 84);
    const day = daysAgo(d); if (day.getUTCDay() === 6 && rand() < 0.7) continue;
    acts.push({ entityType: "opportunity", entityId: pick(made), kind: pick(kinds), body: pick(bodies), authorId: pick(owners), occurredAt: new Date(day.getTime() - Math.floor(rand() * 8) * 3600e3) });
  }
  await db.insert(schema.activities).values(acts);
  // a couple of overdue and due follow-ups for the demo
  const nadia = by("nadia@aristotlehouse.demo"); const omar = by("omar@aristotlehouse.demo");
  for (const [who, title, due] of [[nadia, "Call Cedar Bank about the Q2 roadshow", 0], [nadia, "Review Volt Padel proposal before it goes", 1], [omar, "Chase Marea Hotels for budget sign-off", -2], [omar, "Send Nimbus Air the case studies", 3]] as const) {
    if (who) await db.insert(schema.followUps).values({ entityType: "opportunity", entityId: made[made.length - 1 - Math.floor(rand() * 6)], title, kind: "call", dueDate: iso(daysAgo(-due)), assigneeId: who, createdBy: who });
  }
  void eq;
  console.log(`Demo history: ${made.length} deals, ${acts.length} activities`);
}
