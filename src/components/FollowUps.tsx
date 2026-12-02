import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { addFollowUp, completeFollowUp, snoozeFollowUp } from "@/app/actions/followups";
import { fmtDate } from "./ui";

const KIND_LABEL: Record<string, string> = { call: "Call", email: "Email", meeting: "Meeting", todo: "To do" };

export async function FollowUps({ entityType, entityId, back, people, meId, editable = true }: { entityType: "opportunity" | "account" | "contact"; entityId: string; back: string; people: { id: string; name: string }[]; meId: string; editable?: boolean }) {
  const t0 = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const open = await db.select({ f: schema.followUps, who: schema.users }).from(schema.followUps).leftJoin(schema.users, eq(schema.users.id, schema.followUps.assigneeId))
    .where(and(eq(schema.followUps.entityType, entityType), eq(schema.followUps.entityId, entityId), isNull(schema.followUps.doneAt))).orderBy(asc(schema.followUps.dueDate));
  const done = await db.select().from(schema.followUps).where(and(eq(schema.followUps.entityType, entityType), eq(schema.followUps.entityId, entityId), isNotNull(schema.followUps.doneAt))).orderBy(desc(schema.followUps.doneAt)).limit(5);
  return (
    <div className="card fu">
      <div className="card-head"><h3>Follow-ups</h3><span className="faint" style={{ fontSize: 12 }}>{open.length} open</span></div>
      {!open.length && <p className="faint" style={{ fontSize: 13 }}>Nothing scheduled. Every live deal should have a next step.</p>}
      <ul className="fu-list">
        {open.map(({ f, who }) => {
          const late = f.dueDate < t0; const today = f.dueDate === t0;
          return (
            <li key={f.id} className={late ? "late" : today ? "today" : ""}>
              {editable && <form action={completeFollowUp}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><button className="fu-check" title="Mark done" aria-label="Mark done" /></form>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>{f.title}</div>
                <div className="faint" style={{ fontSize: 12 }}>{KIND_LABEL[f.kind] ?? f.kind} · <span style={{ color: late ? "var(--bad)" : today ? "var(--warn)" : undefined }}>{late ? "overdue, " : today ? "today, " : ""}{fmtDate(f.dueDate, false)}</span>{who && who.id !== meId ? ` · ${who.name}` : ""}</div>
              </div>
              {editable && <form action={snoozeFollowUp} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><button name="days" value="1" className="btn ghost sm" title="Push one day">+1d</button><button name="days" value="7" className="btn ghost sm" title="Push one week">+1w</button></form>}
            </li>
          );
        })}
      </ul>
      {editable && (
        <form action={addFollowUp} className="fu-add">
          <input type="hidden" name="entityType" value={entityType} /><input type="hidden" name="entityId" value={entityId} /><input type="hidden" name="back" value={back} />
          <input name="title" placeholder="Next step, e.g. Call Aisha to confirm budget" required aria-label="Follow-up" />
          <div className="row" style={{ gap: 6 }}>
            <select name="kind" defaultValue="call" style={{ width: 104 }} aria-label="Type"><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="todo">To do</option></select>
            <select name="quick" defaultValue="tomorrow" style={{ width: 118 }} aria-label="When"><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="3d">In 3 days</option><option value="week">Next week</option></select>
            <input type="date" name="dueDate" style={{ width: 140 }} title="Or pick a date" aria-label="Due date" />
            <select name="assigneeId" defaultValue={meId} style={{ flex: 1, minWidth: 110 }} aria-label="Who">{people.map((p) => <option key={p.id} value={p.id}>{p.id === meId ? "Me" : p.name}</option>)}</select>
            <button className="btn primary sm">Add</button>
          </div>
        </form>
      )}
      {done.length > 0 && <details style={{ marginTop: 10 }}><summary className="faint" style={{ fontSize: 12, cursor: "pointer" }}>Recently done ({done.length})</summary><ul className="list-plain">{done.map((f) => <li key={f.id} className="faint" style={{ fontSize: 12.5, textDecoration: "line-through" }}>{f.title}</li>)}</ul></details>}
    </div>
  );
}
