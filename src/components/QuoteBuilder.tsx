"use client";
import { useMemo, useState } from "react";
import { formatMoney } from "@/lib/money";

type Rate = { id: string; category: string; description: string; unit: string; rate: string; currency: string; origRate?: string; origCurrency?: string };
type Supplier = { id: string; name: string; rates: Rate[] };
type RateItem = { id: string; category: string; description: string; unit: string; costRate: string; defaultMarkupPct: string; isFee: boolean };
type QuoteLine = { description: string; unit: string; quantity: string; days: string; unitPrice: string; origCurrency?: string; origPrice?: string };
export type ReceivedQuote = { id: string; ref: string; title: string; category?: string | null; supplierId: string; supplierName: string; validUntil: string | null; lines: QuoteLine[] };
export type Pick = { source: "supplier" | "ratecard"; supplierId?: string; supplierName?: string; rateId: string; category: string; description: string; unit: string; unitCost: string; markupPct?: string; isFee?: boolean; quantity: string; days: string };

const unitLabel = (u: string) => u.replace("_", " ");
const usesDays = (u: string) => ["day", "half_day", "hour"].includes(u);

export function QuoteBuilder({ suppliers, rateCard, quotes = [], optionKey, onAdd, onClose, currency = "AED" }: { suppliers: Supplier[]; rateCard: RateItem[]; quotes?: ReceivedQuote[]; optionKey: string; currency?: string; onAdd: (p: Pick[]) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"suppliers" | "ratecard" | "quotes">(quotes.length ? "quotes" : "suppliers");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [sid, setSid] = useState<string | null>(null);
  const [sel, setSel] = useState<Record<string, { qty: string; days: string }>>({});

  const all = useMemo(() => suppliers.flatMap((s) => s.rates.map((r) => ({ r, s }))), [suppliers]);
  const lowest = useMemo(() => {
    const m = new Map<string, number>();
    for (const { r } of all) { const k = `${r.category}|${r.unit}`; m.set(k, Math.min(m.get(k) ?? Infinity, Number(r.rate))); }
    return m;
  }, [all]);
  const cats = useMemo(() => [...new Set(all.map((x) => x.r.category))].sort(), [all]);
  const match = (text: string) => !q || text.toLowerCase().includes(q.toLowerCase());

  const visibleSuppliers = suppliers.filter((s) => s.rates.length && (!cat || s.rates.some((r) => r.category === cat)) && (match(s.name) || s.rates.some((r) => match(r.description))));
  const quoteRows = quotes.flatMap((qt) => qt.lines.map((l, i) => ({ key: `q:${qt.id}:${i}`, id: `${qt.id}:${i}`, orig: l.origCurrency && l.origCurrency !== currency ? formatMoney(l.origPrice ?? l.unitPrice, l.origCurrency, 2) : "", name: `${qt.supplierName} · ${qt.ref}`, description: l.description, category: qt.title, unit: l.unit, price: l.unitPrice, low: false, item: l, qt })))
    .filter((r) => match(r.description) || match(r.name) || match(r.category));
  const rows = tab === "quotes" ? quoteRows : tab === "ratecard"
    ? rateCard.filter((r) => match(r.description) || match(r.category)).map((r) => ({ key: `rc:${r.id}`, id: r.id, orig: "", name: "", description: r.description, category: r.category, unit: r.unit, price: r.costRate, low: false, item: r }))
    : all.filter(({ r, s }) => (sid ? s.id === sid : true) && (!cat || r.category === cat) && (sid ? match(r.description) : match(r.description) || match(s.name)))
      .sort((a, b) => (a.r.category === b.r.category ? Number(a.r.rate) - Number(b.r.rate) : a.r.category.localeCompare(b.r.category)))
      .map(({ r, s }) => ({ key: `sr:${r.id}`, id: r.id, orig: r.origCurrency && r.origCurrency !== r.currency ? formatMoney(r.origRate ?? r.rate, r.origCurrency, 2) : "", name: s.name, description: r.description, category: r.category, unit: r.unit, price: r.rate, low: (lowest.get(`${r.category}|${r.unit}`) ?? -1) === Number(r.rate) && all.filter((x) => x.r.category === r.category && x.r.unit === r.unit).length > 1, item: r }));
  const showRates = tab === "ratecard" || sid || q || cat;

  const findQuoteLine = (k: string) => { const [, qid, idx] = k.split(":"); const qt = quotes.find((x) => x.id === qid); return qt ? { qt, l: qt.lines[Number(idx)] } : null; };
  const toggle = (k: string, unit: string) => setSel((m) => { const n = { ...m }; if (n[k]) delete n[k]; else { const ql = k.startsWith("q:") ? findQuoteLine(k) : null; n[k] = { qty: ql?.l.quantity ?? "1", days: ql?.l.days ?? (usesDays(unit) ? "1" : "1") }; } return n; });
  const picked = Object.keys(sel);
  const total = picked.reduce((a, k) => {
    const [kind, id] = k.split(":");
    const price = kind === "q" ? findQuoteLine(k)?.l.unitPrice : kind === "rc" ? rateCard.find((r) => r.id === id)?.costRate : all.find((x) => x.r.id === id)?.r.rate;
    return a + Number(price ?? 0) * Number(sel[k].qty || 0) * Number(sel[k].days || 0);
  }, 0);

  function add() {
    const out: Pick[] = picked.map((k) => {
      const [kind, id] = k.split(":");
      if (kind === "q") {
        const { qt, l } = findQuoteLine(k)!;
        return { source: "supplier", supplierId: qt.supplierId, supplierName: qt.supplierName, rateId: "", category: qt.category ?? "", description: l.description, unit: l.unit, unitCost: l.unitPrice, quantity: sel[k].qty || "1", days: sel[k].days || "1" };
      }
      if (kind === "rc") {
        const r = rateCard.find((x) => x.id === id)!;
        return { source: "ratecard", rateId: r.id, category: r.category, description: r.description, unit: r.unit, unitCost: r.costRate, markupPct: r.isFee ? "0" : r.defaultMarkupPct, isFee: r.isFee, quantity: sel[k].qty || "1", days: sel[k].days || "1" };
      }
      const { r, s } = all.find((x) => x.r.id === id)!;
      return { source: "supplier", supplierId: s.id, supplierName: s.name, rateId: r.id, category: r.category, description: r.description, unit: r.unit, unitCost: r.rate, quantity: sel[k].qty || "1", days: sel[k].days || "1" };
    });
    onAdd(out); setSel({});
  }

  const supplier = suppliers.find((s) => s.id === sid);
  return (
    <div className="qb">
      <div className="qb-top">
        <div className="seg">
          {quotes.length > 0 && <button type="button" className={`btn ${tab === "quotes" ? "on" : ""}`} onClick={() => { setTab("quotes"); setSid(null); }}>Quotes received <span className="badge pink" style={{ height: 18, marginLeft: 2 }}>{quotes.length}</span></button>}
          <button type="button" className={`btn ${tab === "suppliers" ? "on" : ""}`} onClick={() => { setTab("suppliers"); }}>Price lists</button>
          <button type="button" className={`btn ${tab === "ratecard" ? "on" : ""}`} onClick={() => { setTab("ratecard"); setSid(null); }}>Our rate card</button>
        </div>
        <div className="qb-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" /></svg><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "suppliers" ? "Search suppliers or items, e.g. LED wall, ambassador" : tab === "quotes" ? "Search quotes" : "Search our rate card"} autoFocus /></div>
        <button type="button" className="btn ghost sm" onClick={onClose}>Close</button>
      </div>
      {tab === "suppliers" && (
        <div className="chips" style={{ padding: "0 18px 12px" }}>
          <button type="button" className={`chip ${!cat ? "on" : ""}`} onClick={() => setCat("")}>All</button>
          {cats.map((c) => <button type="button" key={c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(cat === c ? "" : c)}>{c}</button>)}
        </div>
      )}
      <div className={`qb-body ${tab !== "suppliers" ? "one" : ""}`}>
        {tab === "suppliers" && (
          <div className="qb-sups">
            <button type="button" className={`qb-sup ${!sid ? "on" : ""}`} onClick={() => setSid(null)}><span className="nm">All suppliers</span><span className="faint">{all.length} items</span></button>
            {visibleSuppliers.map((s) => (
              <button type="button" key={s.id} className={`qb-sup ${sid === s.id ? "on" : ""}`} onClick={() => setSid(s.id)}>
                <span className="avatar">{s.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
                <span style={{ minWidth: 0, flex: 1 }}><span className="nm">{s.name}</span><span className="faint" style={{ fontSize: 11.5, display: "block" }}>{[...new Set(s.rates.map((r) => r.category))].join(", ")}</span></span>
                <span className="faint num">{s.rates.length}</span>
              </button>
            ))}
            {!visibleSuppliers.length && <p className="faint" style={{ padding: 12, fontSize: 13 }}>No approved supplier matches.</p>}
          </div>
        )}
        <div className="qb-rates">
          {tab === "suppliers" && <div className="readout" style={{ padding: "4px 4px 10px" }}>{supplier ? supplier.name : q || cat ? "Matching items across all suppliers, cheapest first" : "Every approved supplier price, cheapest first in each category"}</div>}
          {!showRates && null}
          {rows.map((r) => {
            const on = !!sel[r.key];
            return (
              <div key={r.key} className={`qb-rate ${on ? "on" : ""}`}>
                <label className="qb-main">
                  <input type="checkbox" checked={on} onChange={() => toggle(r.key, r.unit)} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontWeight: 500 }}>{r.description}</span>
                    <span className="faint" style={{ display: "block", fontSize: 12 }}>{r.name ? `${r.name} · ` : ""}{r.category}{r.orig ? ` · quoted ${r.orig}, converted` : ""}</span>
                  </span>
                  {r.low && <span className="badge good" title={`Lowest ${r.category} price per ${unitLabel(r.unit)} across your approved suppliers`}>cheapest in {r.category}</span>}
                  <span className="num" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{formatMoney(r.price, currency, 2)}<span className="faint" style={{ fontWeight: 400 }}> / {unitLabel(r.unit)}</span></span>
                </label>
                {on && (
                  <div className="qb-qty">
                    <label>Qty<input value={sel[r.key].qty} onChange={(e) => setSel((m) => ({ ...m, [r.key]: { ...m[r.key], qty: e.target.value } }))} inputMode="decimal" /></label>
                    <label>{r.unit === "hour" ? "Days" : "Days"}<input value={sel[r.key].days} onChange={(e) => setSel((m) => ({ ...m, [r.key]: { ...m[r.key], days: e.target.value } }))} inputMode="decimal" /></label>
                    <span className="faint num" style={{ marginLeft: "auto", fontSize: 12 }}>{formatMoney(Number(r.price) * Number(sel[r.key].qty || 0) * Number(sel[r.key].days || 0), currency, 2)} cost</span>
                  </div>
                )}
              </div>
            );
          })}
          {tab === "quotes" && <div className="readout" style={{ padding: "4px 4px 10px" }}>Prices suppliers quoted for this job, with their quantities</div>}
          {!rows.length && <div className="empty" style={{ padding: 22 }}>Nothing matches. Try another search or category.</div>}
        </div>
      </div>
      <div className="qb-foot">
        <span className="muted">{picked.length ? <>{picked.length} selected · <b className="num" style={{ color: "var(--text)" }}>{formatMoney(total, currency, 2)}</b> cost before markup</> : "Tick the items you need, then set quantities."}</span>
        <button type="button" className="btn primary" disabled={!picked.length} onClick={add}>Add {picked.length || ""} to Option {optionKey}</button>
      </div>
    </div>
  );
}
