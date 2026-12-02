import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getInternalUsers } from "@/lib/org";
import { WORKSTREAMS } from "@/lib/scheduling";
import { updateTask } from "@/app/actions/projects";
import { fmtDateTime, OkNote } from "@/components/ui";

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string; taskId: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  const { id, taskId } = await params; const sp = await searchParams;
  const [t] = await db.select().from(schema.tasks).where(and(eq(schema.tasks.id, taskId), eq(schema.tasks.projectId, id)));
  if (!t) notFound();
  const comments = await db.select({ c: schema.taskComments, u: schema.users }).from(schema.taskComments).innerJoin(schema.users, eq(schema.users.id, schema.taskComments.userId)).where(eq(schema.taskComments.taskId, taskId)).orderBy(asc(schema.taskComments.createdAt));
  const people = await getInternalUsers();
  const editor = can(u, "project:edit");
  const mine = t.assigneeId === u.id;
  return (
    <form action={updateTask} className="split">
      <input type="hidden" name="taskId" value={t.id} />
      <div className="card">
        <OkNote m={sp.ok} />
        <div className="card-head"><Link className="btn ghost sm" href={`/app/projects/${id}/tasks`}>← Tasks</Link>{(editor || mine) && <button className="btn primary sm">Save</button>}</div>
        <label className="f"><span>Task</span><input name="title" defaultValue={t.title} disabled={!editor} /></label>
        <label className="f" style={{ marginTop: 12 }}><span>Description</span><textarea name="description" defaultValue={t.description ?? ""} disabled={!editor && !mine} /></label>
        <label className="f" style={{ marginTop: 12 }}><span>Checklist, one per line. Start a line with [x] when it's done.</span><textarea name="checklist" defaultValue={t.checklist.map((c) => `[${c.done ? "x" : " "}] ${c.text}`).join("\n")} style={{ minHeight: 120, fontFamily: "ui-monospace, monospace", fontSize: 13 }} disabled={!editor && !mine} /></label>
        <h3 style={{ margin: "20px 0 10px" }}>Comments</h3>
        <ul className="list-plain">{comments.map(({ c, u: cu }) => <li key={c.id} style={{ fontSize: 14 }}>{c.body}<div className="faint" style={{ fontSize: 11 }}>{cu.name} · {fmtDateTime(c.createdAt)}</div></li>)}</ul>
        <textarea name="comment" placeholder="Add a comment (saved with the task). Use @name to mention someone." style={{ minHeight: 60, marginTop: 8 }} />
      </div>
      <div className="card stack">
        <label className="f"><span>Status</span><select name="status" defaultValue={t.status} disabled={!editor && !mine}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option></select></label>
        <label className="f"><span>Assignee</span><select name="assigneeId" defaultValue={t.assigneeId ?? ""} disabled={!editor}><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="f"><span>Workstream</span><select name="workstreamKey" defaultValue={t.workstreamKey} disabled={!editor}>{WORKSTREAMS.map((w) => <option key={w.key} value={w.key}>{w.name}</option>)}</select></label>
        <label className="f"><span>Priority</span><select name="priority" defaultValue={t.priority} disabled={!editor}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
        <label className="f"><span>Start</span><input type="date" name="startDate" defaultValue={t.startDate ?? ""} disabled={!editor} /></label>
        <label className="f"><span>Due</span><input type="date" name="dueDate" defaultValue={t.dueDate ?? ""} disabled={!editor} /></label>
        <label className="f"><span>Estimate (hours)</span><input name="estimateHours" defaultValue={t.estimateHours ?? ""} disabled={!editor} /></label>
        {t.anchorMilestoneKey && <p className="hint">Scheduled {Math.abs(t.offsetDays ?? 0)} days {(t.offsetDays ?? 0) < 0 ? "before" : "after"} {t.anchorMilestoneKey.replace(/_/g, " ")} by the production template.</p>}
      </div>
    </form>
  );
}
