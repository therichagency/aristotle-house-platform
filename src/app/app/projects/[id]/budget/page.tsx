import { redirect } from "next/navigation";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { projectBundle } from "@/lib/projectData";
import { updateBudgetLine } from "@/app/actions/projects";
import { Kpi, Money, OkNote } from "@/components/ui";
import { formatMoney, D } from "@/lib/money";

export default async function Budget({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  if (!(can(u, "project:budget") || can(u, "finance:view") || u.role === "account_manager")) redirect(`/app/projects/${id}`);
  const { lines, budget, p } = await projectBundle(id);
  const editable = can(u, "project:budget");
  const c = p.currency;
  return (
    <>
      <OkNote m={sp.ok} />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi heat label="Approved revenue (ex tax)" value={formatMoney(budget.sell, c)} sub={`Baseline from option ${p.selectedOptionKey}`} />
        <Kpi label="Baseline cost" value={formatMoney(budget.baseCost, c)} sub={`Quoted GP ${formatMoney(budget.quotedGp, c)} · ${budget.quotedMargin}%`} />
        <Kpi label="Forecast final cost" value={formatMoney(budget.forecast, c)} sub={`Committed ${formatMoney(budget.committed, c)} · actual ${formatMoney(budget.actual, c)}`} />
        <Kpi label="Forecast gross profit" value={formatMoney(budget.forecastGp, c)} sub={`${budget.forecastMargin}% margin vs ${budget.quotedMargin}% quoted`} />
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Category</th><th>Line</th><th className="right">Sell</th><th className="right">Baseline cost</th><th className="right">Committed</th><th className="right">Actual</th><th className="right">Forecast</th><th className="right">Variance</th><th /></tr></thead>
          <tbody>{lines.map((l) => {
            const variance = D(l.baselineCost).sub(l.forecastCost);
            return (
              <tr key={l.id}>
                <td className="muted">{l.category}{l.isPassThrough && <div className="faint" style={{ fontSize: 10 }}>pass-through</div>}{l.isFee && <div className="faint" style={{ fontSize: 10 }}>fee</div>}</td>
                <td>{l.description}</td>
                <td className="right"><Money v={l.baselineSell} c={c} /></td>
                <td className="right"><Money v={l.baselineCost} c={c} /></td>
                {editable ? (
                  <td colSpan={4} style={{ padding: 4 }}>
                    <form action={updateBudgetLine} className="row" style={{ gap: 4, justifyContent: "flex-end" }}>
                      <input type="hidden" name="lineId" value={l.id} />
                      <input name="committedCost" defaultValue={l.committedCost} style={{ width: 96, textAlign: "right" }} aria-label="Committed" />
                      <input name="actualCost" defaultValue={l.actualCost} style={{ width: 96, textAlign: "right" }} aria-label="Actual" />
                      <input name="forecastCost" defaultValue={l.forecastCost} style={{ width: 96, textAlign: "right" }} aria-label="Forecast" />
                      <span className="num" style={{ width: 96, textAlign: "right", color: variance.isNeg() ? "var(--bad)" : "var(--good)" }}>{formatMoney(variance, c)}</span>
                      <button className="btn ghost sm">Save</button>
                    </form>
                  </td>
                ) : (
                  <><td className="right"><Money v={l.committedCost} c={c} /></td><td className="right"><Money v={l.actualCost} c={c} /></td><td className="right"><Money v={l.forecastCost} c={c} /></td><td className="right num" style={{ color: variance.isNeg() ? "var(--bad)" : undefined }}>{formatMoney(variance, c)}</td></>
                )}
              </tr>
            );
          })}</tbody>
          <tfoot><tr><td colSpan={2}>Total</td><td className="right"><Money v={budget.sell} c={c} /></td><td className="right"><Money v={budget.baseCost} c={c} /></td><td className="right"><Money v={budget.committed} c={c} /></td><td className="right"><Money v={budget.actual} c={c} /></td><td className="right"><Money v={budget.forecast} c={c} /></td><td className="right num">{formatMoney(D(budget.baseCost).sub(budget.forecast), c)}</td><td /></tr></tfoot>
        </table>
      </div>
      <p className="hint" style={{ marginTop: 10 }}>The baseline is frozen from the approved proposal version. Change orders, purchase orders and supplier invoice matching update committed and actual cost automatically in Phase 2; until then, finance and producers record them here.</p>
    </>
  );
}
