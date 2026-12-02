import "server-only";
import { and, eq, gte, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { getStages, getInternalUsers } from "./org";

const DXB = 4 * 3600e3;
export const monthKey = (d: Date | string) => new Date(new Date(d).getTime() + DXB).toISOString().slice(0, 7);
const monthLabel = (k: string) => new Date(k + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
function monthsBack(n: number) {
  const out: string[] = []; const now = new Date(Date.now() + DXB);
  for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); out.push(d.toISOString().slice(0, 7)); }
  return out;
}
function monthsAhead(n: number) {
  const out: string[] = []; const now = new Date(Date.now() + DXB);
  for (let i = 1; i <= n; i++) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1)); out.push(d.toISOString().slice(0, 7)); }
  return out;
}

export async function salesStats(opts: { days?: number } = {}) {
  const stages = await getStages();
  const people = await getInternalUsers();
  const rows = await db.select({ o: schema.opportunities, a: schema.accounts }).from(schema.opportunities).innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId));
  const since = opts.days ? Date.now() - opts.days * 864e5 : 0;
  const closed = rows.filter((r) => (r.o.stageKey === "won" || r.o.stageKey === "lost") && new Date(r.o.closedAt ?? r.o.lastActivityAt).getTime() >= since);
  const won = closed.filter((r) => r.o.stageKey === "won");
  const lost = closed.filter((r) => r.o.stageKey === "lost");
  const open = rows.filter((r) => r.o.stageKey !== "won" && r.o.stageKey !== "lost");
  const sum = (xs: typeof rows) => xs.reduce((a, r) => a + Number(r.o.value), 0);
  const weighted = open.reduce((a, r) => a + Number(r.o.value) * r.o.probability / 100, 0);
  const closeDays = won.map((r) => (new Date(r.o.closedAt ?? r.o.lastActivityAt).getTime() - new Date(r.o.createdAt).getTime()) / 864e5).filter((d) => d >= 0);

  const months = monthsBack(12);
  const wonByMonth = months.map((m) => ({ key: m, label: monthLabel(m), value: rows.filter((r) => r.o.stageKey === "won" && monthKey(r.o.closedAt ?? r.o.lastActivityAt) === m).reduce((a, r) => a + Number(r.o.value), 0) }));
  const createdByMonth = months.map((m) => ({ key: m, label: monthLabel(m), value: rows.filter((r) => monthKey(r.o.createdAt) === m).length }));
  const ahead = monthsAhead(6);
  const forecast = ahead.map((m) => ({ key: m, label: monthLabel(m), value: open.filter((r) => r.o.expectedCloseDate && r.o.expectedCloseDate.slice(0, 7) === m).reduce((a, r) => a + Number(r.o.value) * r.o.probability / 100, 0) }));
  const undated = open.filter((r) => !r.o.expectedCloseDate).reduce((a, r) => a + Number(r.o.value) * r.o.probability / 100, 0);

  const funnel = stages.filter((s) => !s.isWon && !s.isLost).map((s) => { const xs = open.filter((r) => r.o.stageKey === s.key); return { key: s.key, label: s.name, count: xs.length, value: sum(xs) }; });
  const bySource = [...new Set(rows.map((r) => r.o.source))].map((src) => {
    const w = won.filter((r) => r.o.source === src), l = lost.filter((r) => r.o.source === src);
    return { key: src, label: src === "rfp" ? "RFP" : src[0].toUpperCase() + src.slice(1), won: w.length, lost: l.length, wonValue: sum(w), winRate: w.length + l.length ? Math.round((w.length / (w.length + l.length)) * 100) : null, open: sum(open.filter((r) => r.o.source === src)) };
  }).sort((a, b) => b.wonValue - a.wonValue);
  const byOwner = people.map((p) => {
    const w = won.filter((r) => r.o.ownerId === p.id), l = lost.filter((r) => r.o.ownerId === p.id), op = open.filter((r) => r.o.ownerId === p.id);
    return { key: p.id, label: p.name, won: w.length, lost: l.length, wonValue: sum(w), openValue: sum(op), openCount: op.length, winRate: w.length + l.length ? Math.round((w.length / (w.length + l.length)) * 100) : null, avgDeal: w.length ? sum(w) / w.length : 0 };
  }).filter((x) => x.won + x.lost + x.openCount > 0).sort((a, b) => b.wonValue - a.wonValue);
  const lossReasons = Object.entries(lost.reduce<Record<string, number>>((m, r) => { const k = r.o.winLossReason?.trim() || "No reason given"; m[k] = (m[k] ?? 0) + 1; return m; }, {})).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  const topAccounts = Object.values(won.reduce<Record<string, { label: string; value: number; deals: number; id: string }>>((m, r) => { const k = r.a.id; m[k] ??= { id: k, label: r.a.name, value: 0, deals: 0 }; m[k].value += Number(r.o.value); m[k].deals++; return m; }, {})).sort((a, b) => b.value - a.value).slice(0, 6);
  const marginWon = won.map((r) => Number(r.o.forecastMarginPct ?? 0)).filter((x) => x > 0);

  return {
    months, wonByMonth, createdByMonth, forecast, undated, funnel, bySource, byOwner, lossReasons, topAccounts,
    totals: {
      wonValue: sum(won), wonCount: won.length, lostCount: lost.length, openValue: sum(open), openCount: open.length, weighted,
      winRate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : null,
      avgDeal: won.length ? sum(won) / won.length : 0,
      avgDaysToClose: closeDays.length ? Math.round(closeDays.reduce((a, b) => a + b, 0) / closeDays.length) : null,
      avgMargin: marginWon.length ? marginWon.reduce((a, b) => a + b, 0) / marginWon.length : null,
      wonThisYear: rows.filter((r) => r.o.stageKey === "won" && monthKey(r.o.closedAt ?? r.o.lastActivityAt).slice(0, 4) === monthKey(new Date()).slice(0, 4)).reduce((a, r) => a + Number(r.o.value), 0),
    },
  };
}

export async function activityHeat(weeks = 12) {
  const from = new Date(Date.now() - weeks * 7 * 864e5);
  const acts = await db.select({ at: schema.activities.occurredAt, kind: schema.activities.kind }).from(schema.activities).where(and(gte(schema.activities.occurredAt, from), ne(schema.activities.kind, "system")));
  const map = new Map<string, number>();
  for (const a of acts) { const k = new Date(new Date(a.at).getTime() + DXB).toISOString().slice(0, 10); map.set(k, (map.get(k) ?? 0) + 1); }
  // align to Monday-start weeks ending today
  const today = new Date(Date.now() + DXB); today.setUTCHours(0, 0, 0, 0);
  const dow = (today.getUTCDay() + 6) % 7;
  const start = new Date(today.getTime() - ((weeks - 1) * 7 + dow) * 864e5);
  const cells: { date: string; count: number; future: boolean }[] = [];
  for (let i = 0; i < weeks * 7; i++) { const d = new Date(start.getTime() + i * 864e5); const k = d.toISOString().slice(0, 10); cells.push({ date: k, count: map.get(k) ?? 0, future: d > today }); }
  return { cells, total: acts.length };
}

export async function deliveryStats() {
  const projects = await db.select().from(schema.projects).where(inArray(schema.projects.phase, ["planning", "production", "live"]));
  const ids = projects.map((p) => p.id);
  const tasks = ids.length ? await db.select({ projectId: schema.tasks.projectId, status: schema.tasks.status, due: schema.tasks.dueDate }).from(schema.tasks).where(inArray(schema.tasks.projectId, ids)) : [];
  const events = ids.length ? await db.select().from(schema.projectEvents).where(inArray(schema.projectEvents.projectId, ids)) : [];
  const t0 = new Date(Date.now() + DXB).toISOString().slice(0, 10);
  const versions = await db.select({ status: schema.creativeVersions.status }).from(schema.creativeVersions);
  const rfqs = await db.select({ status: schema.quoteRequests.status }).from(schema.quoteRequests);
  return {
    projects: projects.map((p) => {
      const ts = tasks.filter((t) => t.projectId === p.id);
      const upcoming = events.filter((e) => e.projectId === p.id).map((e) => e.startAt.getTime()).sort((a, b) => a - b);
      const ev = upcoming.find((x) => x >= Date.now() - 864e5) ?? upcoming[upcoming.length - 1] ?? null;
      return { id: p.id, ref: p.ref, name: p.name, phase: p.phase, done: ts.filter((t) => t.status === "done").length, total: ts.length, overdue: ts.filter((t) => t.status !== "done" && t.due && t.due < t0).length, event: ev ? new Date(ev).toISOString().slice(0, 10) : null };
    }),
    creative: { inReview: versions.filter((v) => v.status === "in_review").length, changes: versions.filter((v) => v.status === "changes_requested").length, approved: versions.filter((v) => v.status === "approved").length },
    rfq: { waiting: rfqs.filter((r) => r.status === "sent").length, quoted: rfqs.filter((r) => r.status === "quoted").length, accepted: rfqs.filter((r) => r.status === "accepted").length },
  };
}
