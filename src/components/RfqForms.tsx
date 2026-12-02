"use client";
import { useState } from "react";
import { createQuoteRequests, respondToQuote } from "@/app/actions/rfq";
import { formatMoney } from "@/lib/money";

const UNITS = ["item", "day", "half_day", "hour", "sqm", "person", "lump_sum"];
type Item = { description: string; unit: string; quantity: string; days: string; notes?: string };
const blank = (): Item => ({ description: "", unit: "item", quantity: "1", days: "1", notes: "" });

export function RfqForm({ opportunityId, suppliers, seed, defaultTitle }: {
  opportunityId: string; defaultTitle: string;
  suppliers: { id: string; name: string; categories: string[]; coverage: string[] }[];
  seed: { label: string; items: Item[] }[];
}) {
  const [items, setItems] = useState<Item[]>([blank()]);
  const [cat, setCat] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const cats = [...new Set(suppliers.flatMap((s) => s.categories))].sort();
  const shown = suppliers.filter((s) => !cat || s.categories.includes(cat));
  const set = (i: number, p: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <form action={createQuoteRequests} className="rfq-form">
      <input type="hidden" name="opportunityId" value={opportunityId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      {picked.map((id) => <input key={id} type="hidden" name="supplierIds" value={id} />)}
      <input type="hidden" name="category" value={cat} />
      <div className="rfq-step"><span className="step-n">1</span><b>Who should quote?</b><span className="faint" style={{ fontSize: 12 }}>Each supplier only sees their own request.</span></div>
      <div className="chips" style={{ marginBottom: 10 }}>
        <button type="button" className={`chip ${!cat ? "on" : ""}`} onClick={() => setCat("")}>All categories</button>
        {cats.map((c) => <button type="button" key={c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(cat === c ? "" : c)}>{c}</button>)}
      </div>
      <div className="sup-pick">
        {shown.map((s) => {
          const on = picked.includes(s.id);
          return (
            <button type="button" key={s.id} className={`sup-card ${on ? "on" : ""}`} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
              <span className="tick">{on ? "✓" : ""}</span>
              <span style={{ minWidth: 0 }}><b>{s.name}</b><span className="faint" style={{ display: "block", fontSize: 11.5 }}>{s.categories.join(", ")}{s.coverage.length ? ` · ${s.coverage.slice(0, 3).join(", ")}` : ""}</span></span>
            </button>
          );
        })}
      </div>

      <div className="rfq-step" style={{ marginTop: 18 }}><span className="step-n">2</span><b>What do you need?</b>
        {seed.length > 0 && <span className="row" style={{ gap: 6, marginLeft: "auto" }}>{seed.map((sd) => <button type="button" key={sd.label} className="btn ghost sm" onClick={() => setItems(sd.items.length ? sd.items : [blank()])}>Copy from {sd.label}</button>)}</span>}
      </div>
      <div className="form-grid" style={{ marginBottom: 12 }}>
        <label className="f"><span>Request title</span><input name="title" defaultValue={defaultTitle} required /></label>
        <label className="f"><span>Reply by</span><input type="date" name="dueDate" /></label>
        <label className="f full"><span>Brief for suppliers</span><textarea name="brief" placeholder="Dates, venue, access, finish, anything that affects price" style={{ minHeight: 70 }} /></label>
      </div>
      <div className="rfq-items">
        <div className="rfq-row head"><span>Item</span><span>Unit</span><span>Qty</span><span>Days</span><span>Notes</span><span /></div>
        {items.map((it, i) => (
          <div className="rfq-row" key={i}>
            <input value={it.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="e.g. LED wall 4 x 2.5 m with operator" aria-label="Item" />
            <select value={it.unit} onChange={(e) => set(i, { unit: e.target.value })} aria-label="Unit">{UNITS.map((u) => <option key={u} value={u}>{u.replace("_", " ")}</option>)}</select>
            <input value={it.quantity} onChange={(e) => set(i, { quantity: e.target.value })} inputMode="decimal" aria-label="Quantity" />
            <input value={it.days} onChange={(e) => set(i, { days: e.target.value })} inputMode="decimal" aria-label="Days" />
            <input value={it.notes ?? ""} onChange={(e) => set(i, { notes: e.target.value })} placeholder="Optional" aria-label="Notes" />
            <button type="button" className="btn ghost sm" onClick={() => setItems((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [blank()]))} aria-label="Remove">×</button>
          </div>
        ))}
        <button type="button" className="btn ghost sm" onClick={() => setItems((xs) => [...xs, blank()])}>+ Add item</button>
      </div>
      <div className="save-bar">
        <span className="muted" style={{ fontSize: 13 }}>{picked.length ? `${picked.length} supplier${picked.length > 1 ? "s" : ""} selected` : "Pick at least one supplier"} · {items.filter((i) => i.description.trim()).length} item(s)</span>
        <button className="btn primary" disabled={!picked.length || !items.some((i) => i.description.trim())}>Send quote request</button>
      </div>
    </form>
  );
}

type Line = { description: string; unit: string; quantity: string; days: string; unitPrice: string };

export function QuoteResponseForm({ requestId, items, previous }: { requestId: string; items: Item[]; previous?: { lines: Line[]; currency: string; validUntil: string | null; leadTimeDays: number | null; notes: string | null } }) {
  const [lines, setLines] = useState<Line[]>(previous?.lines ?? items.map((i) => ({ description: i.description, unit: i.unit, quantity: i.quantity, days: i.days, unitPrice: "" })));
  const [cur, setCur] = useState(previous?.currency ?? "AED");
  const set = (i: number, p: Partial<Line>) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const n = (v: string) => (isNaN(Number(v)) ? 0 : Number(v));
  const total = lines.reduce((a, l) => a + n(l.unitPrice) * n(l.quantity) * n(l.days), 0);
  return (
    <form action={respondToQuote}>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <div className="rfq-items">
        <div className="rfq-row resp head"><span>Item</span><span>Unit</span><span>Qty</span><span>Days</span><span>Your unit price</span><span className="right">Line total</span></div>
        {lines.map((l, i) => (
          <div className="rfq-row resp" key={i}>
            <input value={l.description} onChange={(e) => set(i, { description: e.target.value })} aria-label="Item" />
            <select value={l.unit} onChange={(e) => set(i, { unit: e.target.value })} aria-label="Unit">{UNITS.map((u) => <option key={u} value={u}>{u.replace("_", " ")}</option>)}</select>
            <input value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} inputMode="decimal" aria-label="Quantity" />
            <input value={l.days} onChange={(e) => set(i, { days: e.target.value })} inputMode="decimal" aria-label="Days" />
            <input value={l.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} inputMode="decimal" placeholder="0.00" aria-label="Unit price" className="price-in" />
            <span className="right num">{formatMoney(n(l.unitPrice) * n(l.quantity) * n(l.days), cur, 2)}</span>
          </div>
        ))}
        <button type="button" className="btn ghost sm" onClick={() => setLines((xs) => [...xs, { description: "", unit: "item", quantity: "1", days: "1", unitPrice: "" }])}>+ Add a line (extras, delivery, options)</button>
      </div>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <label className="f"><span>Currency</span><select name="currency" value={cur} onChange={(e) => setCur(e.target.value)}><option>AED</option><option>SAR</option><option>USD</option></select></label>
        <label className="f"><span>Quote valid until</span><input type="date" name="validUntil" defaultValue={previous?.validUntil ?? ""} /></label>
        <label className="f"><span>Lead time (days)</span><input name="leadTimeDays" inputMode="numeric" defaultValue={previous?.leadTimeDays ?? ""} placeholder="e.g. 10" /></label>
        <label className="f full"><span>Notes, inclusions and exclusions</span><textarea name="notes" defaultValue={previous?.notes ?? ""} placeholder="What's included, payment terms, assumptions" style={{ minHeight: 64 }} /></label>
      </div>
      <div className="save-bar">
        <span>Total <b className="num" style={{ fontSize: 18, marginLeft: 6 }}>{formatMoney(total, cur, 2)}</b> <span className="faint" style={{ fontSize: 12 }}>ex VAT</span></span>
        <button className="btn primary" disabled={total <= 0}>{previous ? "Send revised quote" : "Send quote"}</button>
      </div>
    </form>
  );
}
