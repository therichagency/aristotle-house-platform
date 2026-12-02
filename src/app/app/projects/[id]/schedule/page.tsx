import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { projectBundle } from "@/lib/projectData";
import { saveMilestone, addProjectEvent } from "@/app/actions/projects";
import { Badge, fmtDateTime, OkNote, ErrorNote } from "@/components/ui";

export default async function Schedule({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const { milestones, events, tasks } = await projectBundle(id);
  const venues = await db.select().from(schema.venues).orderBy(asc(schema.venues.name));
  const editable = can(u, "project:edit");
  const canUnlock = u.role === "admin" || u.role === "producer";
  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <div className="split">
        <div className="card" style={{ padding: 0 }}>
          <div style={{ padding: "14px 18px" }}><h2>Milestones</h2><p className="hint">◆ marks a confirmed date. Confirmed dates don't move unless Leadership or a Producer explicitly unlocks them.</p></div>
          <table className="t">
            <thead><tr><th>Milestone</th><th>Date</th><th>Status</th><th>Tasks</th><th>Flags</th><th /></tr></thead>
            <tbody>{milestones.map((m) => {
              const linked = tasks.filter((t) => t.anchorMilestoneKey === m.key);
              return (
                <tr key={m.id} id={`m-${m.id}`}>
                  <td colSpan={6} style={{ padding: 0 }}>
                    <form action={saveMilestone} className="row" style={{ padding: "8px 10px", gap: 8 }}>
                      <input type="hidden" name="milestoneId" value={m.id} />
                      <input name="name" defaultValue={m.name} disabled={!editable} style={{ width: 200 }} />
                      <input type="date" name="date" defaultValue={m.date} disabled={!editable} style={{ width: 150 }} />
                      <select name="status" defaultValue={m.status} disabled={!editable} style={{ width: 110 }}><option value="upcoming">Upcoming</option><option value="at_risk">At risk</option><option value="done">Done</option></select>
                      <span className="faint" style={{ fontSize: 12, width: 60 }}>{linked.length} tasks</span>
                      <label className="row" style={{ gap: 4, fontSize: 12 }}><input type="checkbox" name="isFixed" defaultChecked={m.isFixed} disabled={!editable || (m.isFixed && !canUnlock)} />Confirmed</label>
                      <label className="row" style={{ gap: 4, fontSize: 12 }}><input type="checkbox" name="isClientVisible" defaultChecked={m.isClientVisible} disabled={!editable} />Client</label>
                      {m.isFixed && canUnlock && <label className="row" style={{ gap: 4, fontSize: 12, color: "var(--warn)" }}><input type="checkbox" name="unlock" />Unlock confirmed date</label>}
                      {editable && <button className="btn sm" style={{ marginLeft: "auto" }}>Save</button>}
                    </form>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
          <p className="hint" style={{ padding: "10px 18px" }}>Previewing the knock-on effect of a slipped milestone on dependent tasks, and Gantt dependencies, arrive in Phase 2.</p>
        </div>
        <div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Events and show days</h3>
            <ul className="list-plain">{events.map((e) => <li key={e.id}><div className="row between"><b>{e.name}</b>{e.isDateLocked ? <Badge s="confirmed">confirmed</Badge> : <Badge s="provisional">provisional</Badge>}</div><div className="faint" style={{ fontSize: 12 }}>{fmtDateTime(e.startAt)} to {fmtDateTime(e.endAt)}{e.city ? ` · ${e.city}` : ""} · {e.timezone}</div></li>)}</ul>
          </div>
          {editable && (
            <form action={addProjectEvent} className="card stack">
              <input type="hidden" name="projectId" value={id} />
              <h3>Add a show day, venue or city</h3>
              <input name="name" placeholder="e.g. Riyadh day 1" />
              <div className="row"><input type="date" name="date" required style={{ flex: 1 }} /><input type="date" name="endDate" style={{ flex: 1 }} /></div>
              <div className="row"><input type="time" name="startTime" defaultValue="10:00" style={{ flex: 1 }} /><input type="time" name="endTime" defaultValue="22:00" style={{ flex: 1 }} /></div>
              <div className="row"><input name="city" placeholder="City" style={{ flex: 1 }} /><select name="venueId" style={{ flex: 1 }}><option value="">Venue</option>{venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
              <label className="row"><input type="checkbox" name="locked" defaultChecked /> Confirmed date</label>
              <div><button className="btn">Add</button></div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
