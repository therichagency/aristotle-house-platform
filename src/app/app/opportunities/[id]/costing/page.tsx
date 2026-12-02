import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { loadEstimate, approvalState } from "@/lib/estimates";
import { COST_CATEGORIES, UNITS, getOrg, fxRates } from "@/lib/org";
import { addOption, applyBudgetTemplate, updateEstimateSettings, requestApproval, decideApproval } from "@/app/actions/costing";
import { CostingEditor } from "@/components/CostingEditor";
import { RfqForm } from "@/components/RfqForms";
import { setQuoteRequestStatus } from "@/app/actions/rfq";
import { ErrorNote, fmtDate } from "@/components/ui";
import { Money, Badge, fmtDateTime, OkNote } from "@/components/ui";
import { D, formatMoney } from "@/lib/money";
import { NamedButton } from "@/components/NamedButton";

export const metadata = { title: "Costing" };

export default async function CostingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ option?: string; ok?: string; error?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "costing:view");
  const { id } = await params; const sp = await searchParams;
  const org = await getOrg();
  const { estimate, options } = await loadEstimate(id);
  const current = options.find((o) => o.id === sp.option) ?? options[0];
  const suppliers = await db.select().from(schema.suppliers).where(eq(schema.suppliers.status, "approved")).orderBy(asc(schema.suppliers.name));
  const allRates = suppliers.length ? await db.select().from(schema.supplierRates).where(inArray(schema.supplierRates.supplierId, suppliers.map((s) => s.id))) : [];
  const today = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const fx = fxRates(org.settings);
  const conv = (amt: string, cur: string) => D(amt).mul(fx[cur] ?? "1").div(fx[estimate.currency] ?? "1").toDecimalPlaces(2).toFixed(2);
  const expiredCount = allRates.filter((r) => r.validTo && r.validTo < today).length;
  // expired prices are left out; foreign-currency prices are converted into the quote currency at the Settings rate
  const rates = allRates.filter((r) => !r.validTo || r.validTo >= today).map((r) => ({ ...r, rate: conv(r.rate, r.currency), currency: estimate.currency, origRate: r.rate, origCurrency: r.currency }));
  const rateCard = await db.select().from(schema.rateCardItems).where(eq(schema.rateCardItems.isActive, true)).orderBy(asc(schema.rateCardItems.category));
  const templates = await db.select().from(schema.budgetTemplates);
  const history = await db.select({ c: schema.estimateChanges, by: schema.users }).from(schema.estimateChanges).leftJoin(schema.users, eq(schema.users.id, schema.estimateChanges.userId)).where(eq(schema.estimateChanges.estimateId, estimate.id)).orderBy(desc(schema.estimateChanges.at)).limit(25);
  const [opp] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  const rfqs = await db.select({ r: schema.quoteRequests, s: schema.suppliers }).from(schema.quoteRequests).innerJoin(schema.suppliers, eq(schema.suppliers.id, schema.quoteRequests.supplierId)).where(eq(schema.quoteRequests.opportunityId, id)).orderBy(desc(schema.quoteRequests.createdAt));
  const resps = rfqs.length ? await db.select().from(schema.quoteResponses).where(inArray(schema.quoteResponses.requestId, rfqs.map((x) => x.r.id))).orderBy(desc(schema.quoteResponses.submittedAt)) : [];
  const latestResp = (rid: string) => resps.find((x) => x.requestId === rid);
  const rfqGroups = [...new Set(rfqs.map((x) => x.r.title))].map((t) => {
    const rows = rfqs.filter((x) => x.r.title === t).map((x) => ({ ...x, resp: latestResp(x.r.id) }));
    const inBase = rows.map((x) => (x.resp ? Number(conv(x.resp.total, x.resp.currency)) : null));
    const best = Math.min(...inBase.filter((v): v is number => v !== null));
    return { title: t, rows: rows.map((x, i) => ({ ...x, base: inBase[i], best: inBase[i] !== null && inBase[i] === best && inBase.filter((v) => v !== null).length > 1 })) };
  });
  const quotesForBuilder = rfqs.flatMap((x) => { const rp = latestResp(x.r.id); if (!rp || x.r.status === "closed") return []; return [{ id: rp.id, ref: x.r.ref, title: x.r.title, category: x.r.category, supplierId: x.s.id, supplierName: x.s.name, validUntil: rp.validUntil, lines: rp.lines.map((l) => ({ ...l, unitPrice: conv(l.unitPrice, rp.currency), origCurrency: rp.currency, origPrice: l.unitPrice })) }]; });
  const states = await Promise.all(options.map((o) => approvalState(o)));
  const editable = can(u, "costing:edit");
  // supplier quote comparison: same category, every approved supplier rate
  const usedCats = [...new Set(current.lines.map((l) => l.category))];
  const compare = usedCats.map((cat) => ({ cat, rows: rates.filter((r) => r.category === cat).map((r) => ({ r, s: suppliers.find((s) => s.id === r.supplierId)! })).sort((a, b) => Number(a.r.rate) - Number(b.r.rate)) })).filter((c) => c.rows.length > 1);

  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row">
          <div className="seg">{options.map((o, i) => (
            <Link key={o.id} href={`?option=${o.id}`} className={`btn ${o.id === current.id ? "on" : ""}`}>{o.key} · {o.name}{o.isRecommended ? " ★" : ""}{states[i].needed && !states[i].approved ? " ⚑" : ""}</Link>
          ))}</div>
          {editable && <form action={addOption}><input type="hidden" name="opportunityId" value={id} /><button className="btn ghost">+ New option</button></form>}
          {editable && <form action={addOption}><input type="hidden" name="opportunityId" value={id} /><input type="hidden" name="copyFrom" value={current.id} /><button className="btn ghost">Duplicate {current.key}</button></form>}
        </div>
        <span className="faint" style={{ fontSize: 12 }}>{expiredCount > 0 && <>{expiredCount} expired supplier price{expiredCount > 1 ? "s" : ""} hidden · </>}{history[0] && <>Last saved by {history[0].by?.name ?? "System"}, {fmtDateTime(history[0].c.at)} · </>}Revision {estimate.revision} · {estimate.currency} · tax {estimate.taxRatePct}% · contingency {estimate.contingencyPct}%</span>
      </div>
      <CostingEditor key={`${current.id}-${estimate.revision}`} option={{ ...current, discountPct: String(Number(current.discountPct)), lines: current.lines.map((l) => ({ ...l, quantity: String(Number(l.quantity)), days: String(Number(l.days)), markupPct: String(Number(l.markupPct)), unitCost: Number(l.unitCost).toFixed(2), overtimeCost: String(Number(l.overtimeCost)) })) }} revision={estimate.revision} taxRatePct={estimate.taxRatePct} contingencyPct={estimate.contingencyPct} currency={estimate.currency}
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name, rates: rates.filter((r) => r.supplierId === s.id) }))} rateCard={rateCard} quotes={quotesForBuilder} categories={COST_CATEGORIES} units={UNITS} editable={editable} defaultMarkup="25" />


      <div className="card" id="quotes" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div><h3>Supplier quotes</h3><p className="faint" style={{ fontSize: 12.5, margin: "4px 0 0" }}>Ask approved suppliers to price this job. Replies land here and in the supplier picker, converted to {estimate.currency}.</p></div>
        </div>
        {rfqGroups.map((g) => (
          <div key={g.title} style={{ marginBottom: 18 }}>
            <div className="readout" style={{ marginBottom: 8 }}>{g.title}</div>
            <table className="t">
              <thead><tr><th>Supplier</th><th>Status</th><th className="right">Quote ({estimate.currency})</th><th>Valid until</th><th>Lead time</th><th /></tr></thead>
              <tbody>{g.rows.map((x) => (
                <tr key={x.r.id}>
                  <td><b>{x.s.name}</b><div className="faint mono" style={{ fontSize: 11 }}>{x.r.ref}</div></td>
                  <td><Badge s={x.r.status === "sent" ? "pending" : x.r.status === "quoted" ? "issued" : x.r.status === "accepted" ? "approved" : x.r.status === "declined" ? "rejected" : "draft"}>{x.r.status === "sent" ? "waiting" : x.r.status}</Badge></td>
                  <td className="right num">{x.base !== null ? <>{formatMoney(x.base, estimate.currency, 2)}{x.best && <> <Badge s="good">best price</Badge></>}{x.resp && x.resp.currency !== estimate.currency && <div className="faint" style={{ fontSize: 11 }}>{formatMoney(x.resp.total, x.resp.currency, 2)} quoted</div>}</> : <span className="faint">-</span>}</td>
                  <td className="nowrap">{x.resp?.validUntil ? fmtDate(x.resp.validUntil, false) : "-"}</td>
                  <td>{x.resp?.leadTimeDays != null ? `${x.resp.leadTimeDays} days` : "-"}</td>
                  <td className="right">{editable && x.r.status === "quoted" && <form action={setQuoteRequestStatus} style={{ display: "inline" }}><input type="hidden" name="id" value={x.r.id} /><button name="status" value="accepted" className="btn sm">Mark selected</button></form>}</td>
                </tr>
              ))}</tbody>
            </table>
            {g.rows.some((x) => x.resp?.notes) && <div className="hint" style={{ marginTop: 6 }}>{g.rows.filter((x) => x.resp?.notes).map((x) => <div key={x.r.id}><b>{x.s.name}:</b> {x.resp!.notes}</div>)}</div>}
          </div>
        ))}
        {editable && (
          <details className="box" open={!rfqs.length}>
            <summary>{rfqs.length ? "Send another quote request" : "Request quotes from suppliers"}</summary>
            <div style={{ marginTop: 14 }}>
              <RfqForm opportunityId={id} defaultTitle={opp?.title ?? "Quote request"} suppliers={suppliers.map((s) => ({ id: s.id, name: s.name, categories: s.categories, coverage: s.coverage }))}
                seed={options.map((o) => ({ label: `Option ${o.key}`, items: o.lines.filter((l) => !l.isFee).map((l) => ({ description: l.clientDescription || l.description.replace(/ \([^)]*\)$/, ""), unit: l.unit, quantity: String(Number(l.quantity)), days: String(Number(l.days)), notes: "" })) }))} />
            </div>
          </details>
        )}
      </div>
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
