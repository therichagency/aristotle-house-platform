import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { loadEstimate, approvalState } from "@/lib/estimates";
import { COST_CATEGORIES, UNITS, getOrg } from "@/lib/org";
import { addOption, applyBudgetTemplate, updateEstimateSettings, requestApproval, decideApproval } from "@/app/actions/costing";
import { CostingEditor } from "@/components/CostingEditor";
import { Money, Badge, fmtDateTime, OkNote } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { NamedButton } from "@/components/NamedButton";

export const metadata = { title: "Costing" };

export default async function CostingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ option?: string; ok?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "costing:view");
  const { id } = await params; const sp = await searchParams;
  const org = await getOrg();
  const { estimate, options } = await loadEstimate(id);
  const current = options.find((o) => o.id === sp.option) ?? options[0];
  const suppliers = await db.select().from(schema.suppliers).where(eq(schema.suppliers.status, "approved")).orderBy(asc(schema.suppliers.name));
  const rates = suppliers.length ? await db.select().from(schema.supplierRates).where(inArray(schema.supplierRates.supplierId, suppliers.map((s) => s.id))) : [];
  const rateCard = await db.select().from(schema.rateCardItems).where(eq(schema.rateCardItems.isActive, true)).orderBy(asc(schema.rateCardItems.category));
  const templates = await db.select().from(schema.budgetTemplates);
  const history = await db.select({ c: schema.estimateChanges, by: schema.users }).from(schema.estimateChanges).leftJoin(schema.users, eq(schema.users.id, schema.estimateChanges.userId)).where(eq(schema.estimateChanges.estimateId, estimate.id)).orderBy(desc(schema.estimateChanges.at)).limit(25);
  const states = await Promise.all(options.map((o) => approvalState(o)));
  const editable = can(u, "costing:edit");
  // supplier quote comparison: same category, every approved supplier rate
  const usedCats = [...new Set(current.lines.map((l) => l.category))];
  const compare = usedCats.map((cat) => ({ cat, rows: rates.filter((r) => r.category === cat).map((r) => ({ r, s: suppliers.find((s) => s.id === r.supplierId)! })).sort((a, b) => Number(a.r.rate) - Number(b.r.rate)) })).filter((c) => c.rows.length > 1);

  return (
    <>
      <OkNote m={sp.ok} />
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row">
          <div className="seg">{options.map((o, i) => (
            <Link key={o.id} href={`?option=${o.id}`} className={`btn ${o.id === current.id ? "on" : ""}`}>{o.key} · {o.name}{o.isRecommended ? " ★" : ""}{states[i].needed && !states[i].approved ? " ⚑" : ""}</Link>
          ))}</div>
          {editable && <form action={addOption}><input type="hidden" name="opportunityId" value={id} /><button className="btn ghost">+ New option</button></form>}
          {editable && <form action={addOption}><input type="hidden" name="opportunityId" value={id} /><input type="hidden" name="copyFrom" value={current.id} /><button className="btn ghost">Duplicate {current.key}</button></form>}
        </div>
        <span className="faint" style={{ fontSize: 12 }}>{history[0] && <>Last saved by {history[0].by?.name ?? "System"}, {fmtDateTime(history[0].c.at)} · </>}Revision {estimate.revision} · {estimate.currency} · tax {estimate.taxRatePct}% · contingency {estimate.contingencyPct}%</span>
      </div>
      <CostingEditor key={`${current.id}-${estimate.revision}`} option={{ ...current, discountPct: String(Number(current.discountPct)), lines: current.lines.map((l) => ({ ...l, quantity: String(Number(l.quantity)), days: String(Number(l.days)), markupPct: String(Number(l.markupPct)), unitCost: Number(l.unitCost).toFixed(2), overtimeCost: String(Number(l.overtimeCost)) })) }} revision={estimate.revision} taxRatePct={estimate.taxRatePct} contingencyPct={estimate.contingencyPct} currency={estimate.currency}
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name, rates: rates.filter((r) => r.supplierId === s.id) }))} rateCard={rateCard} categories={COST_CATEGORIES} units={UNITS} editable={editable} defaultMarkup="25" />

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Options side by side</h3>
          <table className="t">
            <thead><tr><th /><>{options.map((o) => <th key={o.id} className="right">{o.key}{o.isRecommended ? " ★" : ""}</th>)}</></tr></thead>
            <tbody>
              {([["Cost", "cost"], ["Sell ex tax", "sell"], ["Tax", "tax"], ["Client total", "total"], ["Gross profit", "grossProfit"]] as const).map(([label, k]) => (
                <tr key={k}><td>{label}</td>{options.map((o) => <td key={o.id} className="right"><Money v={o.totals[k]} /></td>)}</tr>
              ))}
              <tr><td>Margin</td>{options.map((o) => <td key={o.id} className="right num">{o.totals.marginPct}%</td>)}</tr>
              <tr><td>Markup</td>{options.map((o) => <td key={o.id} className="right num">{o.totals.markupPct}%</td>)}</tr>
              <tr><td>Approval</td>{options.map((o, i) => <td key={o.id} className="right">{!states[i].needed ? <Badge s="good">not needed</Badge> : states[i].approved ? <Badge s="good">approved</Badge> : states[i].pending ? <Badge s="warn">pending</Badge> : <Badge s="bad">required</Badge>}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Commercial approval · Option {current.key}</h3>
          {(() => {
            const st = states[options.indexOf(current)];
            if (!st.needed) return <p className="muted">Within thresholds ({org.settings.lowMarginPct}% minimum margin, {org.settings.maxDiscountPct}% maximum discount). No approval needed to issue.</p>;
            return (
              <div className="stack">
                <div className={`notice ${st.approved ? "good" : "warn"}`}>Needs Leadership or Finance approval: {st.reasons.join("; ")}.{st.approved && " Approved for these exact numbers."}</div>
                {st.request && <p className="faint" style={{ fontSize: 12 }}>{st.request.reason}</p>}
                {!st.approved && !st.pending && editable && (
                  <form action={requestApproval} className="row"><input type="hidden" name="opportunityId" value={id} /><input type="hidden" name="optionId" value={current.id} /><input name="note" placeholder="Why (strategic client, volume, etc.)" style={{ flex: 1 }} /><button className="btn">Request approval</button></form>
                )}
                {st.pending && st.request && can(u, "costing:approve") && (
                  <form action={decideApproval} className="row"><input type="hidden" name="requestId" value={st.request.id} /><input type="hidden" name="back" value={`/app/opportunities/${id}/costing?option=${current.id}`} /><input name="note" placeholder="Note" style={{ flex: 1 }} /><NamedButton name="decision" value="approved" className="btn primary">Approve</NamedButton><NamedButton name="decision" value="rejected" className="btn danger">Reject</NamedButton></form>
                )}
                <p className="hint">Changing any price after approval resets it: approvals are tied to the exact cost, sell, discount and tax.</p>
              </div>
            );
          })()}
        </div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Supplier rate comparison</h3>
          {!compare.length && <p className="faint">When two or more approved suppliers have rates in a category used here, they line up here.</p>}
          {compare.map((c) => (
            <div key={c.cat} style={{ marginBottom: 12 }}>
              <div className="readout" style={{ marginBottom: 6 }}>{c.cat}</div>
              <table className="t"><tbody>{c.rows.map(({ r, s }, i) => <tr key={r.id}><td>{s.name}{i === 0 && <> <Badge s="good">lowest</Badge></>}</td><td className="muted">{r.description}</td><td className="right"><Money v={r.rate} c={r.currency} d={2} />/{r.unit.replace("_", " ")}</td></tr>)}</tbody></table>
            </div>
          ))}
        </div>
        <div className="card stack">
          <h3>Templates and settings</h3>
          {editable && (
            <form action={applyBudgetTemplate} className="row">
              <input type="hidden" name="opportunityId" value={id} /><input type="hidden" name="optionId" value={current.id} />
              <select name="templateId" style={{ flex: 1 }}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.lines.length} lines)</option>)}</select>
              <button className="btn">Add to {current.key}</button>
            </form>
          )}
          {editable && (
            <form action={updateEstimateSettings} className="row">
              <input type="hidden" name="opportunityId" value={id} />
              <label className="row" style={{ gap: 6 }}><span className="muted" style={{ fontSize: 13 }}>Tax %</span><input name="taxRatePct" defaultValue={estimate.taxRatePct} style={{ width: 80 }} /></label>
              <label className="row" style={{ gap: 6 }}><span className="muted" style={{ fontSize: 13 }}>Contingency %</span><input name="contingencyPct" defaultValue={estimate.contingencyPct} style={{ width: 80 }} /></label>
              <button className="btn">Update</button>
            </form>
          )}
          <p className="hint">Money rules: line totals round half-up to 2 decimals, tax is calculated once on the taxable sell subtotal after discount, contingency is a cost buffer billed at cost. Pass-through lines carry no markup. Fee lines are sell-only.</p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginBottom: 10 }}>Change history</h3>
        <ul className="list-plain">{history.map(({ c, by }) => <li key={c.id} style={{ fontSize: 13 }}><span>{c.summary}</span><div className="faint" style={{ fontSize: 11 }}>{by?.name ?? "System"} · {fmtDateTime(c.at)}</div></li>)}</ul>
      </div>
      <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>Indicative deal value follows the recommended option: {formatMoney(options.find((o) => o.isRecommended)?.totals.sell ?? 0)}.</p>
    </>
  );
}
