"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lineTotals, optionTotals, formatMoney } from "@/lib/money";
import { saveOption } from "@/app/actions/costing";
import { QuoteBuilder, type Pick, type ReceivedQuote } from "./QuoteBuilder";

const CAT_MAP: Record<string, string> = { Screens: "AV", Printing: "Fabrication", "Furniture rental": "Fabrication", Catering: "Hospitality", Photography: "Creative", Video: "Creative", Digital: "Creative", "Production management": "Staffing" };

type Line = {
  id?: string | null; category: string; description: string; supplierId?: string | null; supplierRateId?: string | null;
  rateCardItemId?: string | null; unit: string; quantity: string; days: string; unitCost: string; overtimeCost: string;
  markupPct: string; isPassThrough: boolean; isFee: boolean; isTaxable: boolean; clientDescription?: string | null; internalNote?: string | null;
};
type Supplier = { id: string; name: string; rates: { id: string; category: string; description: string; unit: string; rate: string; currency: string; origRate?: string; origCurrency?: string }[] };
type RateItem = { id: string; category: string; description: string; unit: string; costRate: string; defaultMarkupPct: string; isFee: boolean };

export function CostingEditor(props: {
  option: { id: string; key: string; name: string; summary: string | null; discountPct: string; isRecommended: boolean; lines: Line[] };
  revision: number; taxRatePct: string; contingencyPct: string; currency: string;
  suppliers: Supplier[]; rateCard: RateItem[]; quotes?: ReceivedQuote[]; categories: string[]; units: string[]; editable: boolean; defaultMarkup: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [lines, setLines] = useState<Line[]>(props.option.lines);
  // numeric columns arrive as "1.0000"; show them the way people type them
  const [name, setName] = useState(props.option.name);
  const [summary, setSummary] = useState(props.option.summary ?? "");
  const [discount, setDiscount] = useState(props.option.discountPct);
  const [rec, setRec] = useState(props.option.isRecommended);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [picker, setPicker] = useState("");
  const [builder, setBuilder] = useState(props.option.lines.length === 0 && props.editable);
  const dirty = useMemo(() => JSON.stringify({ lines, name, summary, discount, rec }) !== JSON.stringify({ lines: props.option.lines, name: props.option.name, summary: props.option.summary ?? "", discount: props.option.discountPct, rec: props.option.isRecommended }), [lines, name, summary, discount, rec, props.option]);

  const safe = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? v : "0");
  const totals = optionTotals(lines.map((l) => ({ ...l, quantity: safe(l.quantity), days: safe(l.days), unitCost: safe(l.unitCost), overtimeCost: safe(l.overtimeCost), markupPct: safe(l.markupPct) })), { discountPct: safe(discount), contingencyPct: props.contingencyPct, taxRatePct: props.taxRatePct });
  const set = (i: number, patch: Partial<Line>) => { setSaved(false); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))); };
  const blank = (): Line => ({ category: props.categories[0], description: "", unit: "item", quantity: "1", days: "1", unitCost: "0", overtimeCost: "0", markupPct: props.defaultMarkup, isPassThrough: false, isFee: false, isTaxable: true });

  function addFromPicker(v: string) {
    setPicker("");
    if (!v) return;
    const [kind, id] = v.split(":");
    if (kind === "blank") return setLines((ls) => [...ls, blank()]);
    if (kind === "rc") {
      const r = props.rateCard.find((x) => x.id === id)!;
      return setLines((ls) => [...ls, { ...blank(), category: r.category, description: r.description, unit: r.unit, unitCost: r.costRate, markupPct: r.isFee ? "0" : r.defaultMarkupPct, isFee: r.isFee, rateCardItemId: r.id }]);
    }
    for (const s of props.suppliers) {
      const r = s.rates.find((x) => x.id === id);
      if (r) return setLines((ls) => [...ls, { ...blank(), category: props.categories.includes(r.category) ? r.category : CAT_MAP[r.category] ?? ls[0]?.category ?? props.categories[0], description: `${r.description} (${s.name})`, unit: r.unit, unitCost: r.rate, supplierId: s.id, supplierRateId: r.id }]);
    }
  }

  function addPicks(ps: Pick[]) {
    setSaved(false);
    setLines((ls) => [...ls, ...ps.map((p): Line => {
      const category = props.categories.includes(p.category) ? p.category : CAT_MAP[p.category] && props.categories.includes(CAT_MAP[p.category]) ? CAT_MAP[p.category] : props.categories[0];
      return p.source === "ratecard"
        ? { ...blank(), category, description: p.description, unit: p.unit, unitCost: p.unitCost, markupPct: p.markupPct ?? props.defaultMarkup, isFee: !!p.isFee, rateCardItemId: p.rateId, quantity: p.quantity, days: p.days }
        : { ...blank(), category, description: `${p.description} (${p.supplierName})`, unit: p.unit, unitCost: Number(p.unitCost).toFixed(2), supplierId: p.supplierId, supplierRateId: p.rateId || null, quantity: p.quantity, days: p.days };
    })]);
    setBuilder(false);
  }

  function save() {
    setErr(null);
    start(async () => {
      const res = await saveOption(JSON.stringify({ revision: props.revision, optionId: props.option.id, name, summary: summary || null, discountPct: safe(discount), isRecommended: rec,
        lines: lines.map((l) => ({ ...l, quantity: safe(l.quantity), days: safe(l.days), unitCost: safe(l.unitCost), overtimeCost: safe(l.overtimeCost), markupPct: safe(l.markupPct) })) }));
      if (!res.ok) setErr(res.error); else { setSaved(true); router.refresh(); }
    });
  }

  const m = (v: string) => formatMoney(v, props.currency, 2);
  const ro = !props.editable;
  return (
    <div className="card" style={{ padding: 0 }}>
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--line)" }} className="row between">
        <div className="row" style={{ flex: 1 }}>
          <span className="readout">Option {props.option.key}</span>
          <input value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} disabled={ro} style={{ maxWidth: 260, fontWeight: 600 }} aria-label="Option name" />
          <input value={summary} onChange={(e) => { setSummary(e.target.value); setSaved(false); }} disabled={ro} placeholder="One-line client summary" style={{ flex: 1, minWidth: 200 }} />
          <label className="row" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" checked={rec} onChange={(e) => setRec(e.target.checked)} disabled={ro} /> Recommended</label>
        </div>
      </div>
      {builder && !ro && <div style={{ padding: 16, borderBottom: "1px solid var(--line)" }}><QuoteBuilder currency={props.currency} quotes={props.quotes} suppliers={props.suppliers} rateCard={props.rateCard} optionKey={props.option.key} onAdd={addPicks} onClose={() => setBuilder(false)} /></div>}
      {lines.length === 0 && !builder && (
        <div className="empty" style={{ margin: 20 }}>
          <h3 style={{ color: "var(--text)", marginBottom: 6 }}>Option {props.option.key} is empty</h3>
          <p>Start from your suppliers' price lists, our rate card, or a budget template.</p>
          {!ro && <div className="row" style={{ justifyContent: "center", marginTop: 12 }}><button type="button" className="btn primary" onClick={() => setBuilder(true)}>Pick from suppliers</button><button type="button" className="btn" onClick={() => setLines((ls) => [...ls, blank()])}>Blank line</button></div>}
        </div>
      )}
      <div style={{ overflowX: "auto", display: lines.length ? undefined : "none" }}>
        <table className="t" style={{ minWidth: 1320 }}>
          <thead><tr><th style={{ width: 120 }}>Category</th><th style={{ minWidth: 320 }}>Description</th><th style={{ width: 170 }}>Supplier</th><th style={{ width: 92 }}>Unit</th><th style={{ width: 70 }}>Qty</th><th style={{ width: 64 }}>Days</th><th style={{ width: 110 }}>Unit cost</th><th style={{ width: 74 }}>Markup %</th><th style={{ width: 64 }} title="Pass-through: re-billed at cost">Pass</th><th style={{ width: 54 }} title="Agency fee: sell-only">Fee</th><th className="right" style={{ width: 120 }}>Cost</th><th className="right" style={{ width: 120 }}>Sell</th><th style={{ width: 30 }} /></tr></thead>
          <tbody>
            {lines.map((l, i) => {
              const t = lineTotals({ ...l, quantity: safe(l.quantity), days: safe(l.days), unitCost: safe(l.unitCost), overtimeCost: safe(l.overtimeCost), markupPct: safe(l.markupPct) });
              const sup = props.suppliers.find((s) => s.id === l.supplierId);
              return (
                <tr key={l.id ?? `new-${i}`}>
                  <td><select value={l.category} onChange={(e) => set(i, { category: e.target.value })} disabled={ro}>{props.categories.map((c) => <option key={c}>{c}</option>)}</select></td>
                  <td><input value={l.description} onChange={(e) => set(i, { description: e.target.value })} disabled={ro} placeholder="What it is" aria-label="Description" /></td>
                  <td><select value={l.supplierId ?? ""} onChange={(e) => set(i, { supplierId: e.target.value || null, supplierRateId: null })} disabled={ro}><option value="">Internal / TBC</option>{props.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{sup && l.supplierRateId && <div className="faint" style={{ fontSize: 10, marginTop: 2 }}>from supplier rate</div>}</td>
                  <td><select value={l.unit} onChange={(e) => set(i, { unit: e.target.value })} disabled={ro}>{props.units.map((u) => <option key={u} value={u}>{u.replace("_", " ")}</option>)}</select></td>
                  <td><input value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} disabled={ro} inputMode="decimal" /></td>
                  <td><input value={l.days} onChange={(e) => set(i, { days: e.target.value })} disabled={ro} inputMode="decimal" /></td>
                  <td><input value={l.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} disabled={ro} inputMode="decimal" /></td>
                  <td><input value={l.isPassThrough || l.isFee ? "0" : l.markupPct} onChange={(e) => set(i, { markupPct: e.target.value })} disabled={ro || l.isPassThrough || l.isFee} inputMode="decimal" /></td>
                  <td><input type="checkbox" checked={l.isPassThrough} onChange={(e) => set(i, { isPassThrough: e.target.checked, isFee: e.target.checked ? false : l.isFee })} disabled={ro} /></td>
                  <td><input type="checkbox" checked={l.isFee} onChange={(e) => set(i, { isFee: e.target.checked, isPassThrough: e.target.checked ? false : l.isPassThrough })} disabled={ro} /></td>
                  <td className="right num nowrap">{m(t.cost.toFixed(2))}</td>
                  <td className="right num nowrap">{m(t.sell.toFixed(2))}</td>
                  <td>{!ro && <button type="button" className="btn ghost sm" onClick={() => { setLines((ls) => ls.filter((_, j) => j !== i)); setSaved(false); }} aria-label="Remove line">×</button>}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={10}>Subtotal</td><td className="right num nowrap">{m(totals.cost)}</td><td className="right num nowrap">{m(totals.sellBeforeDiscount)}</td><td /></tr>
          </tfoot>
        </table>
      </div>
      <div style={{ padding: "14px 20px" }} className="row between">
        {!ro ? (
          <div className="row" style={{ flex: 1 }}>
          <button type="button" className={`btn ${builder ? "" : "primary"}`} onClick={() => setBuilder((b) => !b)}>{builder ? "Hide supplier picker" : "+ Add from suppliers"}</button>
          <select value={picker} onChange={(e) => addFromPicker(e.target.value)} style={{ maxWidth: 440 }} aria-label="Add line">
            <option value="">Quick add a single line…</option>
            <option value="blank:">Blank line</option>
            <optgroup label="Internal rate card">{props.rateCard.map((r) => <option key={r.id} value={`rc:${r.id}`}>{r.category} · {r.description} · {formatMoney(r.costRate, "AED")}/{r.unit.replace("_", " ")}</option>)}</optgroup>
            {props.suppliers.filter((s) => s.rates.length).map((s) => (
              <optgroup key={s.id} label={`Supplier · ${s.name}`}>{s.rates.map((r) => <option key={r.id} value={`sr:${r.id}`}>{r.description} · {formatMoney(r.rate, r.currency)}/{r.unit.replace("_", " ")}{r.origCurrency && r.origCurrency !== r.currency ? ` (${formatMoney(r.origRate ?? r.rate, r.origCurrency)})` : ""}</option>)}</optgroup>
            ))}
          </select>
          </div>
        ) : <span />}
        <div className="row">
          <label className="row" style={{ gap: 6 }}><span className="muted" style={{ fontSize: 13 }}>Discount %</span><input value={discount} onChange={(e) => { setDiscount(e.target.value); setSaved(false); }} disabled={ro} style={{ width: 70 }} inputMode="decimal" /></label>
        </div>
      </div>
      <div className="grid g4" style={{ padding: "0 20px 18px" }}>
        <div className="kpi"><div className="readout">Cost</div><div className="v num" style={{ fontSize: 18 }}>{m(totals.cost)}</div><div className="s">incl. contingency {m(totals.contingency)}</div></div>
        <div className="kpi"><div className="readout">Sell ex tax</div><div className="v num" style={{ fontSize: 18 }}>{m(totals.sell)}</div><div className="s">discount {m(totals.discount)} · tax {m(totals.tax)}</div></div>
        <div className="kpi heat"><div className="readout">Gross profit</div><div className="v num" style={{ fontSize: 18 }}>{m(totals.grossProfit)}</div><div className="s">markup {totals.markupPct}%</div></div>
        <div className="kpi"><div className="readout">Margin</div><div className="v num" style={{ fontSize: 18, color: Number(totals.marginPct) < 20 ? "var(--warn)" : undefined }}>{totals.marginPct}%</div><div className="s">ex pass-through {totals.marginExPassThroughPct}% · pass-through {m(totals.passThrough)}</div></div>
      </div>
      {!ro && (
        <div style={{ padding: "0 20px 18px" }} className="row">
          <button type="button" className="btn primary" onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : "Save costing"}</button>
          {dirty && !pending && <span className="faint" style={{ fontSize: 13 }}>Unsaved changes</span>}
          {saved && !dirty && <span style={{ color: "var(--good)", fontSize: 13 }}>Saved</span>}
          {err && <span className="notice bad" style={{ padding: "6px 10px" }}>{err}</span>}
        </div>
      )}
    </div>
  );
}
