import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { planTemplate, WORKSTREAMS } from "@/lib/scheduling";
import { applyTemplate } from "@/app/actions/projects";
import { fmtDate, ErrorNote, Badge } from "@/components/ui";

export default async function TemplatePreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ templateId?: string; error?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const { id } = await params; const sp = await searchParams;
  const all = await db.select().from(schema.projectTemplates);
  const tpl = all.find((t) => t.id === sp.templateId) ?? all[0];
  const existing = await db.select().from(schema.milestones).where(eq(schema.milestones.projectId, id));
  const existingTasks = await db.select().from(schema.tasks).where(eq(schema.tasks.projectId, id));
  const anchors = Object.fromEntries(existing.map((m) => [m.key, { date: m.date, fixed: m.isFixed }]));
  const plan = planTemplate(tpl, anchors);
  const already = new Set(existingTasks.map((t) => t.templateTaskKey));
  return (
    <>
      <ErrorNote e={sp.error} />
      <div className="row between" style={{ marginBottom: 16 }}>
        <form className="row"><select name="templateId" defaultValue={tpl.id} style={{ width: 320 }}>{all.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="btn">Preview</button></form>
        {anchors.doors_open && <form action={applyTemplate}><input type="hidden" name="projectId" value={id} /><input type="hidden" name="templateId" value={tpl.id} /><button className="btn primary">Apply {plan.tasks.filter((t) => !already.has(`${tpl.key}:${t.key}`)).length} tasks and {plan.milestones.filter((m) => !m.existing).length} milestones</button></form>}
      </div>
      {!anchors.doors_open && <div className="notice warn">This project has no event date yet. Add one under Milestones and events first; every template date is scheduled back from it.</div>}
      <p className="muted" style={{ marginBottom: 16 }}>{tpl.description} Nothing is saved until you apply. Confirmed dates (◆) stay where they are. Tasks that land on a Saturday or Sunday move to the Friday before.</p>
      <div className="grid g2">
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Milestones</h3>
          <table className="t"><tbody>{plan.milestones.map((m) => <tr key={m.key}><td>{m.fixed ? "◆ " : ""}{m.name}</td><td className="nowrap">{fmtDate(m.date)}</td><td>{m.existing ? <Badge s="good">exists</Badge> : <Badge s="violet">new</Badge>}</td></tr>)}</tbody></table>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Tasks</h3>
          <table className="t"><tbody>{plan.tasks.map((t) => (
            <tr key={t.key} style={{ opacity: already.has(`${tpl.key}:${t.key}`) ? 0.45 : 1 }}>
              <td>{t.title}<div className="faint" style={{ fontSize: 11 }}>{WORKSTREAMS.find((w) => w.key === t.workstream)?.name} · {Math.abs(t.offsetDays)} days {t.offsetDays < 0 ? "before" : "after"} {t.anchor.replace(/_/g, " ")}</div></td>
              <td className="nowrap">{fmtDate(t.dueDate, false)}</td>
            </tr>
          ))}</tbody></table>
        </div>
      </div>
    </>
  );
}
