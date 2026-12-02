import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can, roleLabels } from "@/lib/permissions";
import { projectBundle, today } from "@/lib/projectData";
import { getInternalUsers } from "@/lib/org";
import { WORKSTREAMS } from "@/lib/scheduling";
import { addMember, setPhase } from "@/app/actions/projects";
import { Badge, Kpi, Money, fmtDate, OkNote, Initials } from "@/components/ui";
import { FileList } from "@/components/FileList";
import { uploadFile } from "@/app/actions/crm";

export default async function ProjectOverview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const { p, tasks, milestones, events, members, contacts, budget } = await projectBundle(id);
  const t0 = today();
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => t.dueDate && t.dueDate < t0);
  const blocked = open.filter((t) => t.status === "blocked");
  const upcoming = milestones.filter((m) => m.date >= t0 && m.status !== "done").slice(0, 6);
  const templates = await db.select().from(schema.projectTemplates).orderBy(asc(schema.projectTemplates.name));
  const people = await getInternalUsers();
  const showMoney = can(u, "project:budget") || can(u, "finance:view") || u.role === "account_manager";
  const editable = can(u, "project:edit");
  const doneShare = tasks.length ? Math.round(((tasks.length - open.length) / tasks.length) * 100) : 0;
  return (
    <>
      <OkNote m={sp.ok} />
      {!p.templateAppliedId && editable && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <div className="row between">
            <span><b>Next step:</b> apply a production template to schedule the work back from the event date.</span>
            <form action={`/app/projects/${id}/template`} className="row"><select name="templateId" style={{ width: 280 }}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="btn primary sm">Preview template</button></form>
          </div>
        </div>
      )}
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi heat label="Progress" value={`${doneShare}%`} sub={`${tasks.length - open.length} of ${tasks.length} tasks done`} />
        <Kpi label="Overdue" value={overdue.length} sub={`${blocked.length} blocked`} />
        <Kpi label="Event" value={fmtDate(events[0]?.startAt ?? p.endDate)} sub={events.length > 1 ? `${events.length} event days` : events[0]?.city ?? ""} />
        {showMoney ? <Kpi label="Forecast margin" value={`${budget.forecastMargin}%`} sub={<>quoted {budget.quotedMargin}% · sell <Money v={budget.sell} /></>} /> : <Kpi label="Phase" value={p.phase} />}
      </div>
      <div className="split">
        <div>
          <div className="card">
            <div className="card-head"><h2>Needs attention</h2><Link className="btn sm" href={`/app/projects/${id}/tasks`}>All tasks</Link></div>
            {!overdue.length && !blocked.length && <p className="faint">Nothing overdue or blocked.</p>}
            <table className="t"><tbody>{[...blocked, ...overdue.filter((t) => t.status !== "blocked")].slice(0, 10).map((t) => (
              <tr key={t.id}><td><Link className="link" href={`/app/projects/${id}/tasks/${t.id}`}>{t.title}</Link></td><td><Badge s={t.status} /></td><td className="muted">{WORKSTREAMS.find((w) => w.key === t.workstreamKey)?.name}</td><td>{people.find((x) => x.id === t.assigneeId)?.name ?? "Unassigned"}</td><td className="nowrap" style={{ color: "var(--bad)" }}>{fmtDate(t.dueDate, false)}</td></tr>
            ))}</tbody></table>
          </div>
          <div className="card">
            <div className="card-head"><h2>Upcoming milestones</h2><Link className="btn sm" href={`/app/projects/${id}/schedule`}>Schedule</Link></div>
            <table className="t"><tbody>{upcoming.map((m) => <tr key={m.id}><td>{m.isFixed ? "◆ " : ""}{m.name}</td><td className="nowrap">{fmtDate(m.date)}</td><td>{m.isFixed && <Badge s="confirmed">confirmed</Badge>} {m.isClientVisible && <Badge s="violet">client-visible</Badge>}</td></tr>)}</tbody></table>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>Scope</h2>
            <div className="muted" style={{ whiteSpace: "pre-wrap", fontSize: 14 }}>{p.scopeSummary}</div>
          </div>
        </div>
        <div>
          <div className="card">
            <div className="card-head"><h3>Phase</h3><Badge s={p.phase} /></div>
            {editable && <form action={setPhase} className="row"><input type="hidden" name="projectId" value={id} /><select name="phase" defaultValue={p.phase} style={{ flex: 1 }}>{["planning", "production", "live", "reconciliation", "closed"].map((x) => <option key={x}>{x}</option>)}</select><button className="btn sm">Set</button></form>}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Team</h3>
            <ul className="list-plain">{members.map(({ m, u: mu }) => <li key={m.id} className="row"><Initials name={mu.name} />{mu.name}<span className="faint" style={{ fontSize: 12, marginLeft: "auto" }}>{m.role.replace("_", " ")}</span></li>)}</ul>
            {editable && <form action={addMember} className="row" style={{ marginTop: 10 }}><input type="hidden" name="projectId" value={id} /><select name="userId" style={{ flex: 1 }}>{people.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.role ? roleLabels[x.role] : ""})</option>)}</select><select name="role" style={{ width: 130 }}>{["producer", "account_manager", "creative", "procurement", "finance"].map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}</select><button className="btn sm">Add</button></form>}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Client contacts</h3>
            <ul className="list-plain">{contacts.map(({ c }) => <li key={c.id}>{c.name} <span className="faint">{c.title}</span></li>)}</ul>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Files</h3>
            <FileList ownerType="project" ownerId={id} />
            <form action={uploadFile} className="row" style={{ marginTop: 10 }}><input type="hidden" name="ownerType" value="project" /><input type="hidden" name="ownerId" value={id} /><input type="hidden" name="back" value={`/app/projects/${id}`} /><input type="file" name="file" required style={{ flex: 1 }} /><button className="btn sm">Upload</button></form>
          </div>
        </div>
      </div>
    </>
  );
}
