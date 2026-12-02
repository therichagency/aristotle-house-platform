import Link from "next/link";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { projectBundle, today } from "@/lib/projectData";
import { getInternalUsers } from "@/lib/org";
import { WORKSTREAMS } from "@/lib/scheduling";
import { createTask, setTaskStatus, bulkTasks } from "@/app/actions/projects";
import { Badge, fmtDate, OkNote, Initials } from "@/components/ui";
import { NamedButton } from "@/components/NamedButton";

const STATUSES = [["todo", "To do"], ["in_progress", "In progress"], ["blocked", "Blocked"], ["done", "Done"]] as const;

export default async function Tasks({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; ok?: string; who?: string; ws?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const { tasks, events } = await projectBundle(id);
  const people = await getInternalUsers();
  const name = (x: string | null) => people.find((p) => p.id === x)?.name;
  const view = sp.view === "board" ? "board" : "list";
  const t0 = today();
  const list = tasks.filter((t) => (!sp.who || (sp.who === "me" ? t.assigneeId === u.id : t.assigneeId === sp.who)) && (!sp.ws || t.workstreamKey === sp.ws));
  const editable = can(u, "project:edit");
  const back = `/app/projects/${id}/tasks?${new URLSearchParams(Object.entries({ view, who: sp.who ?? "", ws: sp.ws ?? "" }).filter(([, v]) => v))}`;
  return (
    <>
      <OkNote m={sp.ok} />
      <div className="row between" style={{ marginBottom: 14 }}>
        <form className="row">
          <input type="hidden" name="view" value={view} />
          <select name="who" defaultValue={sp.who ?? ""} style={{ width: 180 }}><option value="">Anyone</option><option value="me">Me</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select name="ws" defaultValue={sp.ws ?? ""} style={{ width: 200 }}><option value="">All workstreams</option>{WORKSTREAMS.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select>
          <button className="btn">Filter</button>
        </form>
        <div className="row" style={{ gap: 4 }}>
          <Link className={`btn sm ${view === "list" ? "bone" : ""}`} href={`?view=list`}>List</Link>
          <Link className={`btn sm ${view === "board" ? "bone" : ""}`} href={`?view=board`}>Board</Link>
          <Link className="btn sm" href={`/app/projects/${id}/calendar`}>Calendar</Link>
        </div>
      </div>
      {editable && (
        <form action={createTask} className="card row" style={{ marginBottom: 14 }}>
          <input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={back} />
          <input name="title" placeholder="New task" required style={{ flex: 2, minWidth: 200 }} />
          <select name="workstreamKey" style={{ width: 180 }}>{WORKSTREAMS.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select>
          <select name="assigneeId" style={{ width: 170 }}><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <input type="date" name="dueDate" style={{ width: 160 }} />
          <select name="priority" style={{ width: 110 }}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option><option value="low">Low</option></select>
          {events.length > 1 && <select name="eventId" style={{ width: 150 }}><option value="">All event days</option>{events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}
          <button className="btn primary">Add task</button>
        </form>
      )}
      {view === "board" ? (
        <div className="kanban">
          {STATUSES.map(([k, label]) => {
            const col = list.filter((t) => t.status === k);
            return (
              <div key={k} className="kcol">
                <h4><span>{label}</span><span className="faint">{col.length}</span></h4>
                {col.map((t) => (
                  <div key={t.id} className="kcard">
                    <Link href={`/app/projects/${id}/tasks/${t.id}`}><div className="t1">{t.title}</div>
                      <div className="row between" style={{ marginTop: 6 }}><span className="faint" style={{ fontSize: 11 }}>{WORKSTREAMS.find((w) => w.key === t.workstreamKey)?.name}</span><span className="row" style={{ gap: 6 }}><span style={{ fontSize: 11, color: t.dueDate && t.dueDate < t0 && k !== "done" ? "var(--bad)" : "var(--text-3)" }}>{fmtDate(t.dueDate, false)}</span><Initials name={name(t.assigneeId)} /></span></div>
                    </Link>
                    {(editable || t.assigneeId === u.id) && (
                      <form action={setTaskStatus} className="row" style={{ gap: 4, marginTop: 8 }}>
                        <input type="hidden" name="taskId" value={t.id} />
                        {STATUSES.filter(([s]) => s !== k).map(([s, l]) => <NamedButton key={s} name="status" value={s} className="btn ghost sm" style={{ padding: "0 6px" }}>{l}</NamedButton>)}
                      </form>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <form action={bulkTasks}>
          <input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={back} />
          {editable && (
            <div className="row card" style={{ marginBottom: 12, padding: "10px 14px" }}>
              <span className="readout">Selected tasks</span>
              <select name="assigneeId" style={{ width: 170 }}><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <NamedButton name="op" value="assign" className="btn sm">Assign</NamedButton>
              <input name="days" type="number" placeholder="± days" style={{ width: 90 }} />
              <NamedButton name="op" value="shift" className="btn sm">Reschedule</NamedButton>
              <select name="status" style={{ width: 130 }}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <NamedButton name="op" value="status" className="btn sm">Set status</NamedButton>
            </div>
          )}
          {WORKSTREAMS.map((w) => {
            const ws = list.filter((t) => t.workstreamKey === w.key);
            if (!ws.length) return null;
            return (
              <div key={w.key} className="card" style={{ padding: 0, marginBottom: 12 }}>
                <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }} className="row between"><h3>{w.name}</h3><span className="faint">{ws.filter((t) => t.status === "done").length}/{ws.length} done</span></div>
                <table className="t"><tbody>{ws.map((t) => {
                  const late = t.dueDate && t.dueDate < t0 && t.status !== "done";
                  return (
                    <tr key={t.id}>
                      {editable && <td style={{ width: 30 }}><input type="checkbox" name="taskIds" value={t.id} aria-label={`Select ${t.title}`} /></td>}
                      <td><Link className="link" href={`/app/projects/${id}/tasks/${t.id}`} style={t.status === "done" ? { textDecoration: "line-through", opacity: .6 } : undefined}>{t.title}</Link>{t.checklist.length > 0 && <span className="faint" style={{ fontSize: 11 }}> · {t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>}</td>
                      <td style={{ width: 110 }}><Badge s={t.status} /></td>
                      <td style={{ width: 80 }}>{t.priority !== "normal" && <Badge s={t.priority} />}</td>
                      <td style={{ width: 160 }}>{name(t.assigneeId) ?? <span className="faint">Unassigned</span>}</td>
                      <td style={{ width: 120 }} className="nowrap"><span style={{ color: late ? "var(--bad)" : undefined }}>{fmtDate(t.dueDate, false)}</span></td>
                    </tr>
                  );
                })}</tbody></table>
              </div>
            );
          })}
          {!list.length && <div className="empty">No tasks yet. Apply a template from the project overview or add tasks above.</div>}
        </form>
      )}
    </>
  );
}
