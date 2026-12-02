import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { D, formatMoney } from "@/lib/money";
import { PageHead, Badge, fmtDate } from "@/components/ui";

export const metadata = { title: "Projects" };

export default async function Projects() {
  const u = await requireInternal();
  assertCan(u, "project:view");
  const projects = await db.select({ p: schema.projects, a: schema.accounts, owner: schema.users }).from(schema.projects)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.projects.accountId)).leftJoin(schema.users, eq(schema.users.id, schema.projects.ownerId)).orderBy(asc(schema.projects.endDate));
  const tasks = await db.select().from(schema.tasks);
  const ms = await db.select().from(schema.milestones);
  const lines = await db.select().from(schema.projectBudgetLines);
  const today = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const showMoney = can(u, "project:budget") || can(u, "finance:view");
  return (
    <>
      <PageHead kicker="Delivery" title="Projects"><a className="btn" href="/api/export/tasks">Export tasks CSV</a></PageHead>
      {!projects.length && <div className="empty">No projects yet. Projects are created from an approved proposal.</div>}
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Project</th><th>Client</th><th>Phase</th><th>Owner</th><th>Event</th><th>Next milestone</th><th className="right">Open</th><th className="right">Overdue</th><th className="right">Blocked</th>{showMoney && <><th className="right">Sell</th><th className="right">Forecast margin</th></>}</tr></thead>
          <tbody>{projects.map(({ p, a, owner }) => {
            const ts = tasks.filter((t) => t.projectId === p.id);
            const open = ts.filter((t) => t.status !== "done");
            const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
            const blocked = open.filter((t) => t.status === "blocked");
            const next = ms.filter((m) => m.projectId === p.id && m.date >= today && m.status !== "done").sort((x, y) => x.date.localeCompare(y.date))[0];
            const ls = lines.filter((l) => l.projectId === p.id);
            const sell = ls.reduce((s, l) => s.add(l.baselineSell), D(0)); const fc = ls.reduce((s, l) => s.add(l.forecastCost), D(0));
            const margin = sell.isZero() ? "-" : sell.sub(fc).div(sell).mul(100).toFixed(1) + "%";
            return (
              <tr key={p.id}>
                <td><Link className="link" href={`/app/projects/${p.id}`}>{p.name}</Link><div className="faint mono">{p.ref}</div></td>
                <td>{a.name}</td><td><Badge s={p.phase} /></td><td>{owner?.name}</td><td className="nowrap">{fmtDate(p.endDate)}</td>
                <td>{next ? <>{next.name} <span className="faint">{fmtDate(next.date, false)}</span></> : "-"}</td>
                <td className="right num">{open.length}</td>
                <td className="right num" style={{ color: overdue.length ? "var(--bad)" : undefined }}>{overdue.length}</td>
                <td className="right num" style={{ color: blocked.length ? "var(--warn)" : undefined }}>{blocked.length}</td>
                {showMoney && <><td className="right num">{formatMoney(sell)}</td><td className="right num">{margin}</td></>}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </>
  );
}
