import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can, assertCan } from "@/lib/permissions";
import { decideApproval } from "@/app/actions/costing";
import { pipelineRows } from "@/lib/queries";
import { D, formatMoney } from "@/lib/money";
import { PageHead, Kpi, Badge, fmtDateTime, Money } from "@/components/ui";
import { NamedButton } from "@/components/NamedButton";

export const metadata = { title: "Finance" };

export default async function Finance() {
  const u = await requireInternal();
  if (!can(u, "finance:view")) assertCan(u, "costing:approve");
  const reqs = await db.select({ r: schema.approvalRequests, by: schema.users }).from(schema.approvalRequests).leftJoin(schema.users, eq(schema.users.id, schema.approvalRequests.requestedBy)).orderBy(desc(schema.approvalRequests.createdAt)).limit(30);
  const rows = await pipelineRows();
  const open = rows.filter((r) => !["won", "lost"].includes(r.o.stageKey));
  const lines = await db.select({ l: schema.projectBudgetLines, p: schema.projects }).from(schema.projectBudgetLines).innerJoin(schema.projects, eq(schema.projects.id, schema.projectBudgetLines.projectId));
  const byProject = new Map<string, { p: typeof schema.projects.$inferSelect; sell: ReturnType<typeof D>; base: ReturnType<typeof D>; fc: ReturnType<typeof D> }>();
  for (const { l, p } of lines) {
    const x = byProject.get(p.id) ?? { p, sell: D(0), base: D(0), fc: D(0) };
    x.sell = x.sell.add(l.baselineSell); x.base = x.base.add(l.baselineCost); x.fc = x.fc.add(l.forecastCost);
    byProject.set(p.id, x);
  }
  const confirmed = [...byProject.values()].reduce((a, x) => a.add(x.sell), D(0));
  const expectedGp = [...byProject.values()].reduce((a, x) => a.add(x.sell.sub(x.fc)), D(0));
  return (
    <>
      <PageHead kicker="Commercial" title="Finance" />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi heat label="Confirmed revenue" value={formatMoney(confirmed)} sub={`${byProject.size} projects, ex tax`} />
        <Kpi label="Expected gross profit" value={formatMoney(expectedGp)} sub={confirmed.isZero() ? "" : `${expectedGp.div(confirmed).mul(100).toFixed(1)}% forecast margin`} />
        <Kpi label="Weighted pipeline" value={formatMoney(open.reduce((a, r) => a.add(r.weighted), D(0)))} sub={`${open.length} open opportunities`} />
        <Kpi label="Pending approvals" value={reqs.filter((x) => x.r.status === "pending").length} sub="Margin and discount" />
      </div>
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Margin and discount approvals</h2>
        {!reqs.length && <p className="faint">No approval requests yet.</p>}
        <table className="t"><tbody>{reqs.map(({ r, by }) => (
          <tr key={r.id}>
            <td><Badge s={r.status} /></td><td style={{ fontSize: 13 }}>{r.reason}<div className="faint" style={{ fontSize: 11 }}>{by?.name} · {fmtDateTime(r.createdAt)}</div></td>
            <td style={{ width: 340 }}>{r.status === "pending" && can(u, "costing:approve") ? (
              <form action={decideApproval} className="row" style={{ gap: 4 }}><input type="hidden" name="requestId" value={r.id} /><input type="hidden" name="back" value="/app/finance" /><input name="note" placeholder="Note" style={{ flex: 1 }} /><NamedButton name="decision" value="approved" className="btn primary sm">Approve</NamedButton><NamedButton name="decision" value="rejected" className="btn danger sm">Reject</NamedButton></form>
            ) : <span className="faint" style={{ fontSize: 12 }}>{r.note}</span>}</td>
          </tr>
        ))}</tbody></table>
      </div>
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Project profitability</h2>
        <table className="t">
          <thead><tr><th>Project</th><th className="right">Revenue</th><th className="right">Quoted GP</th><th className="right">Quoted margin</th><th className="right">Forecast GP</th><th className="right">Forecast margin</th></tr></thead>
          <tbody>{[...byProject.values()].map((x) => (
            <tr key={x.p.id}><td><Link className="link" href={`/app/projects/${x.p.id}/budget`}>{x.p.ref} · {x.p.name}</Link></td><td className="right"><Money v={x.sell.toFixed(2)} /></td><td className="right"><Money v={x.sell.sub(x.base).toFixed(2)} /></td><td className="right num">{x.sell.isZero() ? "-" : x.sell.sub(x.base).div(x.sell).mul(100).toFixed(1) + "%"}</td><td className="right"><Money v={x.sell.sub(x.fc).toFixed(2)} /></td><td className="right num">{x.sell.isZero() ? "-" : x.sell.sub(x.fc).div(x.sell).mul(100).toFixed(1) + "%"}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className="faint" style={{ fontSize: 12 }}>Invoices, payment milestones, supplier invoices and cash forecasting arrive in Phase 2. Accounting integration follows in Phase 3.</p>
    </>
  );
}
