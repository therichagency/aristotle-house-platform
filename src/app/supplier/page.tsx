import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { supplierIdFor } from "@/lib/permissions";
import { SUPPLIER_CATEGORIES, UNITS } from "@/lib/org";
import { saveSupplierProfile, addSupplierRate, deleteSupplierRate, uploadSupplierDocument, submitOnboarding } from "@/app/actions/suppliers";
import { Badge, Money, fmtDate, ErrorNote, OkNote } from "@/components/ui";

export const metadata = { title: "Supplier portal" };

export default async function SupplierHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const sid = await supplierIdFor(u);
  if (!sid) return <div className="empty">Your account isn't linked to a supplier yet. Contact Aristotle House procurement.</div>;
  const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, sid));
  if (s.status === "suspended") return <div className="notice bad">This supplier account is suspended. Contact Aristotle House procurement.</div>;
  const rates = await db.select().from(schema.supplierRates).where(eq(schema.supplierRates.supplierId, sid));
  const docs = await db.select().from(schema.files).where(and(eq(schema.files.ownerType, "supplier"), eq(schema.files.ownerId, sid)));
  const steps = [
    ["Company profile", !!s.phone && s.categories.length > 0],
    ["Coverage and capabilities", s.coverage.length > 0 && !!s.capabilities],
    ["Licence and insurance", !!s.tradeLicenceNo && !!s.insuranceExpiry],
    ["Rates", rates.length > 0],
    ["Submitted for review", !!s.onboardingSubmittedAt],
  ] as const;
  return (
    <>
      <div className="readout"><span className="dot" />Welcome</div>
      <h1 style={{ fontSize: 32, margin: "8px 0 6px" }}>{s.name}</h1>
      <div className="row" style={{ marginBottom: 24 }}><Badge s={s.status}>{s.status === "pending" ? "under review" : s.status}</Badge></div>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 18 }}>
          {steps.map(([label, done], i) => <span key={label} className="row" style={{ gap: 8 }}><span className="avatar" style={{ background: done ? "var(--violet)" : undefined, color: done ? "#fff" : undefined }}>{done ? "✓" : i + 1}</span><span className={done ? "" : "muted"}>{label}</span></span>)}
        </div>
      </div>
      <form action={saveSupplierProfile} className="card">
        <div className="card-head"><h2>Company profile</h2><button className="btn primary sm">Save profile</button></div>
        <div className="form-grid">
          <label className="f"><span>Company name</span><input name="name" defaultValue={s.name} /></label>
          <label className="f"><span>Website</span><input name="website" defaultValue={s.website ?? ""} /></label>
          <label className="f"><span>Email</span><input name="email" type="email" defaultValue={s.email ?? ""} /></label>
          <label className="f"><span>Phone</span><input name="phone" defaultValue={s.phone ?? ""} /></label>
          <div className="full"><span className="readout">Service categories</span>
            <div className="row" style={{ marginTop: 8 }}>{SUPPLIER_CATEGORIES.map((c) => <label key={c} className="row" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" name="categories" value={c} defaultChecked={s.categories.includes(c)} />{c}</label>)}</div>
          </div>
          <label className="f full"><span>Coverage areas (comma separated)</span><input name="coverage" defaultValue={s.coverage.join(", ")} placeholder="Dubai, Abu Dhabi, Riyadh" /></label>
          <label className="f full"><span>Capabilities</span><textarea name="capabilities" defaultValue={s.capabilities ?? ""} placeholder="Workshop size, crews, kit, specialisms" /></label>
          <label className="f"><span>Portfolio link</span><input name="portfolioUrl" defaultValue={s.portfolioUrl ?? ""} /></label>
          <label className="f"><span>References</span><input name="references" defaultValue={s.references ?? ""} placeholder="Client, project, contact" /></label>
          <label className="f"><span>Trade licence number</span><input name="tradeLicenceNo" defaultValue={s.tradeLicenceNo ?? ""} /></label>
          <label className="f"><span>Trade licence expiry</span><input type="date" name="tradeLicenceExpiry" defaultValue={s.tradeLicenceExpiry ?? ""} /></label>
          <label className="f"><span>Insurance provider</span><input name="insuranceProvider" defaultValue={s.insuranceProvider ?? ""} /></label>
          <label className="f"><span>Insurance expiry</span><input type="date" name="insuranceExpiry" defaultValue={s.insuranceExpiry ?? ""} /></label>
        </div>
      </form>
      <div className="card" id="rates">
        <h2 style={{ marginBottom: 12 }}>Rates</h2>
        <table className="t"><thead><tr><th>Category</th><th>Description</th><th>Unit</th><th className="right">Rate</th><th>Valid to</th><th /></tr></thead>
          <tbody>{rates.map((r) => <tr key={r.id}><td>{r.category}</td><td>{r.description}</td><td>{r.unit.replace("_", " ")}</td><td className="right"><Money v={r.rate} c={r.currency} d={2} /></td><td>{fmtDate(r.validTo)}</td><td className="right"><form action={deleteSupplierRate}><input type="hidden" name="id" value={r.id} /><button className="btn ghost sm">Remove</button></form></td></tr>)}</tbody></table>
        <form action={addSupplierRate} className="row" style={{ marginTop: 12 }}>
          <select name="category" style={{ width: 160 }}>{SUPPLIER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <input name="description" placeholder="e.g. Brand ambassador, 10-hour day" style={{ flex: 2, minWidth: 200 }} required />
          <select name="unit" style={{ width: 120 }}>{UNITS.map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</select>
          <input name="rate" placeholder="Rate" inputMode="decimal" style={{ width: 110 }} required />
          <select name="currency" style={{ width: 90 }}><option>AED</option><option>SAR</option><option>USD</option></select>
          <input type="date" name="validTo" style={{ width: 160 }} />
          <button className="btn">Add rate</button>
        </form>
      </div>
      <div className="card" id="documents">
        <h2 style={{ marginBottom: 12 }}>Documents</h2>
        <ul className="list-plain">{docs.map((f) => <li key={f.id}><a className="link" href={`/api/files/${f.id}`} target="_blank">{f.name}</a> <span className="faint">{fmtDate(f.createdAt)}</span></li>)}</ul>
        <form action={uploadSupplierDocument} className="row" style={{ marginTop: 12 }}>
          <select name="docKind" style={{ width: 170 }}><option value="licence">Trade licence</option><option value="insurance">Insurance certificate</option><option value="portfolio">Portfolio</option><option value="other">Other</option></select>
          <input type="file" name="file" required style={{ flex: 1 }} />
          <button className="btn">Upload</button>
        </form>
        <p className="hint">Licence and insurance documents are visible only to Aristotle House procurement, production and finance.</p>
      </div>
      {!s.onboardingSubmittedAt && <form action={submitOnboarding}><button className="btn primary" style={{ height: 44 }}>Submit for review</button></form>}
      <p className="faint" style={{ marginTop: 20, fontSize: 12 }}>Quote requests, purchase orders and invoices will appear here as those features go live.</p>
    </>
  );
}
