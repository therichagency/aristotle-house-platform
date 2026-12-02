import "server-only";
import { and, eq, gte, lte, or, inArray, isNotNull, ne } from "drizzle-orm";
import { db, schema } from "@/db";

export type CalItem = {
  id: string; kind: "task" | "milestone" | "event" | "pitch" | "hold" | "booking";
  title: string; start: string; end: string; // YYYY-MM-DD inclusive, in Asia/Dubai
  time?: string; href: string; projectRef?: string; projectId?: string; status?: string; done?: boolean; expired?: boolean; who?: string | null;
};

const dubaiDate = (d: Date) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);
const dubaiTime = (d: Date) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(11, 16);

/** One scheduling model: company, project and personal calendars are filters over the same records. */
export async function calendarItems(opts: { from: string; to: string; projectId?: string; userId?: string; includePipeline?: boolean; kinds?: string[] }) {
  const { from, to } = opts;
  const out: CalItem[] = [];
  const projects = await db.select().from(schema.projects);
  const pref = new Map(projects.map((p) => [p.id, p.ref]));
  const users = new Map((await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users)).map((u) => [u.id, u.name]));

  const tw = [isNotNull(schema.tasks.dueDate), gte(schema.tasks.dueDate, from), lte(schema.tasks.dueDate, to)];
  if (opts.projectId) tw.push(eq(schema.tasks.projectId, opts.projectId));
  if (opts.userId) tw.push(eq(schema.tasks.assigneeId, opts.userId));
  for (const t of await db.select().from(schema.tasks).where(and(...tw))) {
    out.push({ id: t.id, kind: "task", title: t.title, start: t.dueDate!, end: t.dueDate!, href: `/app/projects/${t.projectId}/tasks/${t.id}`, projectRef: pref.get(t.projectId), projectId: t.projectId, status: t.status, done: t.status === "done", who: t.assigneeId ? users.get(t.assigneeId) : null });
  }

  let memberProjectIds: string[] | null = null;
  if (opts.userId) memberProjectIds = (await db.select().from(schema.projectMembers).where(eq(schema.projectMembers.userId, opts.userId))).map((m) => m.projectId);

  const mw = [gte(schema.milestones.date, from), lte(schema.milestones.date, to)];
  if (opts.projectId) mw.push(eq(schema.milestones.projectId, opts.projectId));
  if (memberProjectIds) mw.push(memberProjectIds.length ? inArray(schema.milestones.projectId, memberProjectIds) : eq(schema.milestones.projectId, "00000000-0000-0000-0000-000000000000"));
  for (const m of await db.select().from(schema.milestones).where(and(...mw))) {
    out.push({ id: m.id, kind: "milestone", title: `${m.isFixed ? "◆ " : ""}${m.name}`, start: m.date, end: m.date, href: `/app/projects/${m.projectId}/schedule#m-${m.id}`, projectRef: pref.get(m.projectId), projectId: m.projectId, done: m.status === "done" });
  }

  const ew = [lte(schema.projectEvents.startAt, new Date(`${to}T23:59:59+04:00`)), gte(schema.projectEvents.endAt, new Date(`${from}T00:00:00+04:00`))];
  if (opts.projectId) ew.push(eq(schema.projectEvents.projectId, opts.projectId));
  if (memberProjectIds) ew.push(memberProjectIds.length ? inArray(schema.projectEvents.projectId, memberProjectIds) : eq(schema.projectEvents.projectId, "00000000-0000-0000-0000-000000000000"));
  for (const e of await db.select().from(schema.projectEvents).where(and(...ew))) {
    out.push({ id: e.id, kind: "event", title: `${pref.get(e.projectId)} · ${e.name}${e.city ? ` · ${e.city}` : ""}`, start: dubaiDate(e.startAt), end: dubaiDate(new Date(e.endAt.getTime() - 1)), time: `${dubaiTime(e.startAt)}–${dubaiTime(e.endAt)}`, href: `/app/projects/${e.projectId}/schedule`, projectRef: pref.get(e.projectId), projectId: e.projectId, status: e.isDateLocked ? "confirmed" : "provisional" });
  }

  const cw = [ne(schema.calendarItems.status, "released"), lte(schema.calendarItems.startAt, new Date(`${to}T23:59:59+04:00`)), gte(schema.calendarItems.endAt, new Date(`${from}T00:00:00+04:00`))];
  if (opts.projectId) cw.push(eq(schema.calendarItems.projectId, opts.projectId));
  if (opts.userId) cw.push(or(eq(schema.calendarItems.userId, opts.userId), memberProjectIds?.length ? inArray(schema.calendarItems.projectId, memberProjectIds) : eq(schema.calendarItems.userId, opts.userId))!);
  const now = Date.now();
  for (const c of await db.select().from(schema.calendarItems).where(and(...cw))) {
    const expired = c.status === "provisional" && !!c.holdExpiresAt && c.holdExpiresAt.getTime() < now;
    out.push({ id: c.id, kind: c.kind === "crew_booking" ? "booking" : "hold", title: `${c.status === "provisional" ? "Hold: " : ""}${c.title}${expired ? " (expired)" : ""}`, start: dubaiDate(c.startAt), end: dubaiDate(new Date(c.endAt.getTime() - 1)), href: c.projectId ? `/app/projects/${c.projectId}/schedule` : `/app/calendar?item=${c.id}`, projectRef: c.projectId ? pref.get(c.projectId) : undefined, projectId: c.projectId ?? undefined, status: c.status, expired, who: c.userId ? users.get(c.userId) : null });
  }

  if (opts.includePipeline && !opts.projectId) {
    const opps = await db.select().from(schema.opportunities).where(and(ne(schema.opportunities.stageKey, "won"), ne(schema.opportunities.stageKey, "lost")));
    for (const o of opps) {
      if (opts.userId && o.ownerId !== opts.userId) continue;
      if (o.pitchDeadline && o.pitchDeadline >= from && o.pitchDeadline <= to) out.push({ id: `pitch-${o.id}`, kind: "pitch", title: `Pitch due · ${o.title}`, start: o.pitchDeadline, end: o.pitchDeadline, href: `/app/opportunities/${o.id}` });
      if (o.eventDate && o.eventDate >= from && o.eventDate <= to) out.push({ id: `pev-${o.id}`, kind: "hold", title: `Pipeline event · ${o.title}`, start: o.eventDate, end: o.eventDate, href: `/app/opportunities/${o.id}`, status: "provisional" });
    }
  }
  const kinds = opts.kinds?.filter(Boolean);
  return (kinds?.length ? out.filter((i) => kinds.includes(i.kind)) : out).sort((a, b) => a.start.localeCompare(b.start) || a.kind.localeCompare(b.kind));
}
