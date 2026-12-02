"use client";
import { useMemo, useState } from "react";
import { addSupplierRatesBulk } from "@/app/actions/suppliers";

const CITIES = ["Dubai", "Abu Dhabi", "Sharjah", "Ras Al Khaimah", "Riyadh", "Jeddah", "Dammam", "Doha", "Muscat", "Bahrain", "Kuwait", "Cairo"];

export function CoverageField({ initial }: { initial: string }) {
  const [v, setV] = useState(initial);
  const list = v.split(",").map((x) => x.trim()).filter(Boolean);
  const toggle = (c: string) => setV((list.includes(c) ? list.filter((x) => x !== c) : [...list, c]).join(", "));
  return (
    <div>
      <input name="coverage" value={v} onChange={(e) => setV(e.target.value)} placeholder="Tap cities below or type your own" />
      <div className="chips" style={{ marginTop: 10 }}>
        {CITIES.map((c) => <button type="button" key={c} className={`chip ${list.includes(c) ? "on" : ""}`} onClick={() => toggle(c)}>{list.includes(c) ? "✓ " : "+ "}{c}</button>)}
      </div>
    </div>
  );
}

const UNIT_ALIASES: Record<string, string> = { each: "item", ea: "item", pc: "item", unit: "item", daily: "day", "half day": "half_day", "half-day": "half_day", hr: "hour", m2: "sqm", pax: "person", head: "person", "lump sum": "lump_sum", fixed: "lump_sum", package: "lump_sum" };
const UNITS = ["item", "day", "half_day", "hour", "sqm", "person", "lump_sum"];

export function BulkPriceImport({ categories, defaultCategory }: { categories: string[]; defaultCategory: string }) {
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const rows = useMemo(() => text.split(/\r?\n/).map((l) => l.split(l.includes("\t") ? "\t" : ",").map((c) => c.trim().replace(/^"|"$/g, ""))).filter((c) => c.some(Boolean) && !/^desc/i.test(c[0] ?? "")), [text]);
  const parsed = rows.map(([d = "", u = "", r = "", c = ""]) => {
    const unit = UNITS.includes(u.toLowerCase()) ? u.toLowerCase() : UNIT_ALIASES[u.toLowerCase()] ?? "item";
    const rate = r.replace(/[^\d.]/g, "");
    return { d, unit, rate, cat: categories.find((x) => x.toLowerCase() === c.toLowerCase()) ?? defaultCategory, ok: !!d && !!rate && !isNaN(Number(rate)) };
  });
  const good = parsed.filter((p) => p.ok).length;
  async function readFile(f?: File | null) { if (f) setText(await f.text()); }
  const sample = "Description,Unit,Price,Category\nLED wall 3.9mm per sqm,sqm,450,Screens\nBrand ambassador 10-hour shift,day,950,Staffing\nTruss and rigging package,lump_sum,12500,Lighting";
  const template = "data:text/csv;charset=utf-8," + encodeURIComponent(sample);
  return (
    <form action={addSupplierRatesBulk} className="bulk">
      <div className={`drop ${drag ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}>
        <textarea name="bulk" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Paste rows straight from Excel or Google Sheets, or drop a CSV file here.\n\nColumns: Description, Unit, Price, Category (optional)\n\n" + sample} style={{ minHeight: 150, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12.5 }} />
      </div>
      <div className="row between" style={{ marginTop: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <label className="btn sm" style={{ cursor: "pointer" }}>Choose CSV file<input type="file" accept=".csv,.txt,.tsv" hidden onChange={(e) => readFile(e.target.files?.[0])} /></label>
          <a className="btn ghost sm" href={template} download="aristotle-house-price-list.csv">Download template</a>
          <select name="defaultCategory" defaultValue={defaultCategory} style={{ width: 170, height: 28, padding: "0 28px 0 8px", fontSize: 12 }} aria-label="Category for rows without one">{categories.map((c) => <option key={c}>{c}</option>)}</select>
          <select name="currency" defaultValue="AED" style={{ width: 84, height: 28, padding: "0 24px 0 8px", fontSize: 12 }} aria-label="Currency"><option>AED</option><option>SAR</option><option>USD</option></select>
        </div>
        <button className="btn primary" disabled={!good}>{good ? `Add ${good} price${good > 1 ? "s" : ""}` : "Add prices"}</button>
      </div>
      {parsed.length > 0 && (
        <table className="t" style={{ marginTop: 12 }}>
          <thead><tr><th>Preview</th><th>Unit</th><th>Category</th><th className="right">Price</th></tr></thead>
          <tbody>{parsed.slice(0, 12).map((p, i) => <tr key={i} style={{ opacity: p.ok ? 1 : .5 }}><td>{p.d || <span className="faint">missing description</span>}</td><td>{p.unit.replace("_", " ")}</td><td>{p.cat}</td><td className="right num">{p.ok ? Number(p.rate).toLocaleString("en-GB", { minimumFractionDigits: 2 }) : <span style={{ color: "var(--warn)" }}>no price, skipped</span>}</td></tr>)}</tbody>
        </table>
      )}
      {parsed.length > 12 && <p className="hint">and {parsed.length - 12} more rows</p>}
    </form>
  );
}
