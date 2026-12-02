import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { calendarItems } from "@/lib/calendar";
import { getInternalUsers } from "@/lib/org";
import { CalendarView, calRange, type CalView } from "@/components/CalendarView";
import { addHold, setHoldStatus } from "@/app/actions/projects";
import { PageHead, Badge, fmtDate } from "@/components/ui";
import { NamedButton } from "@/components/NamedButton";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireInternal();
  const sp = await searchParams;
  const scope = sp.scope === "me" ? "me" : "company";
  const view = (["month", "week", "day", "agenda"].includes(sp.view ?? "") ? sp.view : "month") as CalView;
  const d = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const r = calRange(view, d);
  const person = scope === "me" ? u.id : sp.person || undefined;
  const items = await calendarItems({ from: r.from, to: r.to, projectId: sp.project || undefined, userId: person, includePipeline: can(u, "pipeline:view") && !sp.project, kinds: sp.kind ? [sp.kind] : undefined });
  const projects = await db.select().from(schema.projects).orderBy(asc(schema.projects.ref));
  const people = await getInternalUsers();
  const holds = await db.select().from(schema.calendarItems).where(eq(schema.calendarItems.status, "provisional")).orderBy(asc(schema.calendarItems.startAt));
  const base = { scope, view, d, project: sp.project ?? "", person: sp.person ?? "", kind: sp.kind ?? "" };
  const href = (p: Record<string, string>) => "/app/calendar?" + new URLSearchParams(Object.entries({ ...base, ...p }).filter(([, v]) => v)).toString();
  const editable = can(u, "project:edit");
  return (
    <>
      <PageHead kicker="Shared schedule" title={scope === "me" ? "My calendar" : "Company calendar"}>
        <a className={`btn ${scope === "company" ? "bone" : ""}`} href={href({ scope: "company" })}>Company</a>
        <a className={`btn ${scope === "me" ? "bone" : ""}`} href={href({ scope: "me", person: "" })}>My calendar</a>
      </PageHead>
      <form className="row" style={{ marginBottom: 16 }}>
        <input type="hidden" name="scope" value={scope} /><input type="hidden" name="view" value={view} /><input type="hidden" name="d" value={d} />
        <select name="project" defaultValue={sp.project ?? ""} style={{ maxWidth: 260 }}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.ref} · {p.name}</option>)}</select>
        {scope === "company" && <select name="person" defaultValue={sp.person ?? ""} style={{ maxWidth: 200 }}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <select name="kind" defaultValue={sp.kind ?? ""} style={{ maxWidth: 180 }}><option value="">All items</option><option value="event">Events</option><option value="milestone">Milestones</option><option value="task">Tasks</option><option value="hold">Holds</option><option value="booking">Crew bookings</option><option value="pitch">Pitch deadlines</option></select>
        <button className="btn">Filter</button>
      </form>
      <CalendarView items={items} view={view} d={d} href={href} />
      <div className="grid g2" style={{ marginTop: 20 }}>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Provisional holds</h3>
          {!holds.length && <p className="faint">No open holds.</p>}
          <ul className="list-plain">{holds.map((h) => {
            const expired = !!h.holdExpiresAt && h.holdExpiresAt.getTime() < Date.now();
            return (
              <li key={h.id} className="row between">
                <span>{h.title} <span className="faint">{fmtDate(h.startAt)}</span> {expired ? <Badge s="bad">hold expired {fmtDate(h.holdExpiresAt)}</Badge> : h.holdExpiresAt && <Badge s="warn">expires {fmtDate(h.holdExpiresAt)}</Badge>}</span>
                {editable && <form action={setHoldStatus} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="back" value={href({})} /><NamedButton name="status" value="confirmed" className="btn sm">Confirm</NamedButton><NamedButton name="status" value="released" className="btn ghost sm">Release</NamedButton></form>}
              </li>
            );
          })}</ul>
        </div>
        {editable && (
          <form action={addHold} className="card stack">
            <h3>Add a hold or booking</h3>
            <input type="hidden" name="back" value={href({})} />
            <input name="title" placeholder="e.g. Dubai Design District plaza" required />
            <div className="row">
              <select name="kind" style={{ flex: 1 }}><option value="venue_hold">Venue hold</option><option value="crew_booking">Crew booking</option><option value="meeting">Meeting</option></select>
              <select name="status" style={{ flex: 1 }}><option value="provisional">Provisional</option><option value="confirmed">Confirmed</option></select>
            </div>
            <div className="row"><label className="f" style={{ flex: 1 }}><span>From</span><input type="date" name="date" required /></label><label className="f" style={{ flex: 1 }}><span>To</span><input type="date" name="endDate" /></label><label className="f" style={{ flex: 1 }}><span>Hold expires</span><input type="date" name="holdExpires" /></label></div>
            <div className="row">
              <select name="projectId" style={{ flex: 1 }}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.ref} · {p.name}</option>)}</select>
              <select name="userId" style={{ flex: 1 }}><option value="">No person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </div>
            <div><button className="btn">Add</button></div>
          </form>
        )}
      </div>
    </>
  );
}
