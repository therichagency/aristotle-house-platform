import Link from "next/link";
import { and, asc, count, desc, eq, inArray, isNull, lt, ne, notInArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { calendarItems } from "@/lib/calendar";
import { addDays } from "@/lib/scheduling";
import { setTaskStatus } from "@/app/actions/projects";
import { Badge, fmtDate, fmtDateTime } from "@/components/ui";
import { D, formatMoney } from "@/lib/money";
import { NamedButton } from "@/components/NamedButton";
import { completeFollowUp, snoozeFollowUp } from "@/app/actions/followups";

export const metadata = { title: "My Work" };

export default async function MyWork() {
  const u = await requireInternal();
  const t0 = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const tasks = await db.select({ t: schema.tasks, p: schema.projects }).from(schema.tasks).innerJoin(schema.projects, eq(schema.projects.id, schema.tasks.projectId))
    .where(and(eq(schema.tasks.assigneeId, u.id), ne(schema.tasks.status, "done"))).orderBy(asc(schema.tasks.dueDate));
  const overdue = tasks.filter((x) => x.t.dueDate && x.t.dueDate < t0);
  const week = tasks.filter((x) => x.t.dueDate && x.t.dueDate >= t0 && x.t.dueDate <= addDays(t0, 7));
  const later = tasks.filter((x) => !x.t.dueDate || x.t.dueDate > addDays(t0, 7));
  const approvals = can(u, "costing:approve") ? await db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.status, "pending")).orderBy(asc(schema.approvalRequests.createdAt)) : [];
  const opps = await db.select().from(schema.opportunities).where(and(eq(schema.opportunities.ownerId, u.id), ne(schema.opportunities.stageKey, "won"), ne(schema.opportunities.stageKey, "lost"))).orderBy(asc(schema.opportunities.nextActionDue));
  const notes = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt))).orderBy(desc(schema.notifications.createdAt)).limit(8);
  const leader = can(u, "pipeline:view") && (can(u, "costing:approve") || can(u, "finance:view") || can(u, "settings:manage"));
  let glance: { pipe: string; openDeals: number; live: number; overdueAll: number; inReview: number } | null = null;
  if (leader) {
    const openOpps = await db.select({ v: schema.opportunities.value }).from(schema.opportunities).where(notInArray(schema.opportunities.stageKey, ["won", "lost"]));
    const [{ n: live }] = await db.select({ n: count() }).from(schema.projects).where(inArray(schema.projects.phase, ["planning", "production", "live"]));
    const [{ n: overdueAll }] = await db.select({ n: count() }).from(schema.tasks).where(and(ne(schema.tasks.status, "done"), lt(schema.tasks.dueDate, t0)));
    const [{ n: inReview }] = await db.select({ n: count() }).from(schema.creativeVersions).where(eq(schema.creativeVersions.status, "in_review"));
    glance = { pipe: formatMoney(openOpps.reduce((a, o) => a.add(D(o.v)), D(0))), openDeals: openOpps.length, live, overdueAll, inReview };
  }
  const fus = await db.select().from(schema.followUps).where(and(eq(schema.followUps.assigneeId, u.id), isNull(schema.followUps.doneAt), lt(schema.followUps.dueDate, addDays(t0, 8)))).orderBy(asc(schema.followUps.dueDate));
  const ids = (t: string) => fus.filter((f) => f.entityType === t).map((f) => f.entityId);
  const fuOpps = ids("opportunity").length ? await db.select({ id: schema.opportunities.id, name: schema.opportunities.title }).from(schema.opportunities).where(inArray(schema.opportunities.id, ids("opportunity"))) : [];
  const fuAccs = ids("account").length ? await db.select({ id: schema.accounts.id, name: schema.accounts.name }).from(schema.accounts).where(inArray(schema.accounts.id, ids("account"))) : [];
  const fuCons = ids("contact").length ? await db.select({ id: schema.contacts.id, name: schema.contacts.name }).from(schema.contacts).where(inArray(schema.contacts.id, ids("contact"))) : [];
  const fuLink = (f: (typeof fus)[number]) => f.entityType === "opportunity" ? { href: `/app/opportunities/${f.entityId}`, name: fuOpps.find((x) => x.id === f.entityId)?.name } : f.entityType === "account" ? { href: `/app/accounts/${f.entityId}`, name: fuAccs.find((x) => x.id === f.entityId)?.name } : { href: `/app/contacts/${f.entityId}`, name: fuCons.find((x) => x.id === f.entityId)?.name };
  const agenda = await calendarItems({ from: t0, to: addDays(t0, 14), userId: u.id, includePipeline: true });
  const Row = ({ x }: { x: (typeof tasks)[number] }) => (
    <tr>
      <td><Link className="link" href={`/app/projects/${x.p.id}/tasks/${x.t.id}`}>{x.t.title}</Link><div className="faint" style={{ fontSize: 11 }}>{x.p.ref} · {x.p.name}</div></td>
      <td style={{ width: 100 }}><Badge s={x.t.status} /></td>
      <td style={{ width: 110 }} className="nowrap"><span style={{ color: x.t.dueDate && x.t.dueDate < t0 ? "var(--bad)" : undefined }}>{fmtDate(x.t.dueDate, false)}</span></td>
      <td style={{ width: 90 }}><form action={setTaskStatus}><input type="hidden" name="taskId" value={x.t.id} /><NamedButton name="status" value="done" className="btn ghost sm">Done ✓</NamedButton></form></td>
    </tr>
  );
  return (
    <>
      <div className="page-head"><div><div className="readout"><span className="dot" />{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" })}</div><h1>Good to see you, {u.name.split(" ")[0]}.</h1></div></div>
      {glance && (
        <div className="stat-row">
          <Link href="/app/pipeline" className="kpi heat"><div className="readout">Open pipeline</div><div className="v">{glance.pipe}</div><div className="s">{glance.openDeals} live deals</div></Link>
          <Link href="/app/projects" className="kpi"><div className="readout">Projects in delivery</div><div className="v">{glance.live}</div><div className="s">Planning, production or live</div></Link>
          <Link href="/app/projects" className="kpi"><div className="readout">Overdue tasks</div><div className="v" style={{ color: glance.overdueAll ? "var(--bad)" : undefined }}>{glance.overdueAll}</div><div className="s">Across every project</div></Link>
          <Link href="/app/projects" className="kpi"><div className="readout">Creative with clients</div><div className="v">{glance.inReview}</div><div className="s">Versions waiting for client review</div></Link>
        </div>
      )}
      <div className="split">
        <div>
          <div className="card">
            <div className="card-head"><h2>Follow-ups</h2><span className="faint">{fus.filter((f) => f.dueDate <= t0).length} due today or overdue</span></div>
            {!fus.length && <p className="faint">No follow-ups due this week.</p>}
            <ul className="fu-list">{fus.map((f) => { const l = fuLink(f); const late = f.dueDate < t0; const today = f.dueDate === t0; return (
              <li key={f.id} className={late ? "late" : today ? "today" : ""}>
                <form action={completeFollowUp}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value="/app" /><button className="fu-check" title="Mark done" aria-label="Mark done" /></form>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 500 }}>{f.title}</div><div className="faint" style={{ fontSize: 12 }}><Link className="link" href={l.href}>{l.name ?? "Open"}</Link> · <span style={{ color: late ? "var(--bad)" : today ? "var(--warn)" : undefined }}>{late ? "overdue, " : today ? "today, " : ""}{fmtDate(f.dueDate, false)}</span></div></div>
                <form action={snoozeFollowUp} className="row" style={{ gap: 4 }}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value="/app" /><button name="days" value="1" className="btn ghost sm">+1d</button><button name="days" value="7" className="btn ghost sm">+1w</button></form>
              </li>); })}</ul>
          </div>
          <div className="card">
            <div className="card-head"><h2>My tasks</h2><span className="faint">{tasks.length} open</span></div>
            {!tasks.length && <p className="faint">No open tasks assigned to you.</p>}
            {overdue.length > 0 && <><div className="readout" style={{ color: "var(--bad)", margin: "6px 0" }}>Overdue</div><table className="t"><tbody>{overdue.map((x) => <Row key={x.t.id} x={x} />)}</tbody></table></>}
            {week.length > 0 && <><div className="readout" style={{ margin: "14px 0 6px" }}>Next 7 days</div><table className="t"><tbody>{week.map((x) => <Row key={x.t.id} x={x} />)}</tbody></table></>}
            {later.length > 0 && <details style={{ marginTop: 14 }}><summary className="readout" style={{ cursor: "pointer" }}>Later ({later.length})</summary><table className="t"><tbody>{later.map((x) => <Row key={x.t.id} x={x} />)}</tbody></table></details>}
          </div>
          <div className="card">
            <div className="card-head"><h2>Next two weeks</h2><Link className="btn sm" href="/app/calendar?scope=me">My calendar</Link></div>
            {!agenda.length && <p className="faint">Nothing scheduled.</p>}
            <table className="t"><tbody>{agenda.slice(0, 14).map((i) => <tr key={i.id}><td className="nowrap" style={{ width: 110 }}>{fmtDate(i.start, false)}</td><td><span className={`ev ${i.kind === "booking" ? "hold" : i.kind}`} style={{ display: "inline-block", margin: 0 }}>{i.kind}</span></td><td><Link className="link" href={i.href}>{i.title}</Link> <span className="faint">{i.projectRef}</span></td></tr>)}</tbody></table>
          </div>
        </div>
        <div>
          {approvals.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: 10 }}>Approvals waiting on you</h3>
              <ul className="list-plain">{approvals.map((a) => <li key={a.id} style={{ fontSize: 13 }}>{a.reason}<div><Link className="link" href="/app/finance">Review</Link></div></li>)}</ul>
            </div>
          )}
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>My deals: next actions</h3>
            {!opps.length && <p className="faint">No open opportunities.</p>}
            <ul className="list-plain">{opps.map((o) => {
              const late = o.nextActionDue && o.nextActionDue < t0;
              return <li key={o.id}><Link className="link" href={`/app/opportunities/${o.id}`}>{o.title}</Link><div style={{ fontSize: 12, color: late ? "var(--bad)" : !o.nextAction ? "var(--warn)" : "var(--text-2)" }}>{o.nextAction ?? "No next action set"}{o.nextActionDue && ` · ${fmtDate(o.nextActionDue, false)}`}</div></li>;
            })}</ul>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Notifications</h3>
            {!notes.length && <p className="faint">You're all caught up.</p>}
            <ul className="list-plain">{notes.map((n) => <li key={n.id} style={{ fontSize: 13 }}>{n.href ? <Link className="link" href={n.href}>{n.title}</Link> : n.title}{n.body && <div className="muted" style={{ fontSize: 12 }}>{n.body}</div>}<div className="faint" style={{ fontSize: 11 }}>{fmtDateTime(n.createdAt)}</div></li>)}</ul>
          </div>
        </div>
      </div>
    </>
  );
}
