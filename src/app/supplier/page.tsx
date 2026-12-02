import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { supplierIdFor } from "@/lib/permissions";
import { SUPPLIER_CATEGORIES, UNITS } from "@/lib/org";
import { saveSupplierProfile, addSupplierRate, deleteSupplierRate, uploadSupplierDocument, submitOnboarding, updateSupplierRate } from "@/app/actions/suppliers";
import { Badge, Money, fmtDate, ErrorNote, OkNote } from "@/components/ui";
import { CoverageField, BulkPriceImport } from "@/components/SupplierFields";
import { QuoteResponseForm } from "@/components/RfqForms";
import { declineQuote } from "@/app/actions/rfq";

export const metadata = { title: "Supplier portal" };

function StepHead({ n, title, sub, done }: { n: number; title: string; sub: string; done: boolean }) {
  return (
    <div className="step-head">
      <span className={`step-n ${done ? "done" : ""}`}>{done ? "✓" : n}</span>
      <div><h2>{title}</h2><p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>{sub}</p></div>
    </div>
  );
}

export default async function SupplierHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const sid = await supplierIdFor(u);
  if (!sid) return <div className="empty">Your account isn't linked to a supplier yet. Contact Aristotle House procurement.</div>;
  const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, sid));
  if (s.status === "suspended") return <div className="notice bad">This supplier account is suspended. Contact Aristotle House procurement.</div>;
  const rates = await db.select().from(schema.supplierRates).where(eq(schema.supplierRates.supplierId, sid));
  const docs = await db.select().from(schema.files).where(and(eq(schema.files.ownerType, "supplier"), eq(schema.files.ownerId, sid)));
  const rfqs = await db.select().from(schema.quoteRequests).where(eq(schema.quoteRequests.supplierId, sid)).orderBy(desc(schema.quoteRequests.createdAt));
  const responses = rfqs.length ? await db.select().from(schema.quoteResponses).where(inArray(schema.quoteResponses.requestId, rfqs.map((r) => r.id))).orderBy(desc(schema.quoteResponses.submittedAt)) : [];
  const latest = (id: string) => responses.find((x) => x.requestId === id);
  const openRfqs = rfqs.filter((r) => r.status === "sent" || r.status === "quoted");
  const doneRfqs = rfqs.filter((r) => !(r.status === "sent" || r.status === "quoted"));
  const steps = [
    { id: "profile", label: "Company", done: !!s.phone && !!s.email },
    { id: "services", label: "Services and coverage", done: s.categories.length > 0 && s.coverage.length > 0 && !!s.capabilities },
    { id: "compliance", label: "Licence and insurance", done: !!s.tradeLicenceNo && !!s.insuranceExpiry },
    { id: "rates", label: "Price list", done: rates.length > 0 },
    { id: "documents", label: "Documents", done: docs.length > 0 },
    { id: "submit", label: "Submit", done: !!s.onboardingSubmittedAt },
  ];
  const pct = Math.round((steps.filter((x) => x.done).length / steps.length) * 100);
  const next = steps.find((x) => !x.done);
  const missing = [!s.categories.length && "service categories", !s.coverage.length && "coverage areas", !s.tradeLicenceNo && "trade licence number", !s.insuranceExpiry && "insurance expiry"].filter(Boolean) as string[];
  const today = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const expired = rates.filter((r) => r.validTo && r.validTo < today);
  const byCat = SUPPLIER_CATEGORIES.map((c) => ({ c, rows: rates.filter((r) => r.category === c) })).filter((g) => g.rows.length);

  return (
    <>
      <div className="onb-hero">
        <div>
          <div className="readout"><span className="dot" />Supplier portal</div>
          <h1 style={{ fontSize: 34, margin: "10px 0 8px" }}>{s.name}</h1>
          <div className="row"><Badge s={s.status}>{s.status === "pending" ? "under review" : s.status === "invited" ? "setting up" : s.status}</Badge>{next && <span className="muted" style={{ fontSize: 13 }}>Next: <a className="link" href={`#${next.id}`}>{next.label}</a></span>}</div>
        </div>
        <div className="onb-ring" style={{ ["--p" as string]: pct }}><div><b>{pct}%</b><span>complete</span></div></div>
      </div>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />

      {rfqs.length > 0 && (
        <section className="card rfq-inbox" id="rfq" style={{ marginBottom: 20 }}>
          <div className="card-head"><div><div className="readout"><span className="dot" />Quote requests</div><h2 style={{ marginTop: 8 }}>{openRfqs.filter((r) => r.status === "sent").length ? `${openRfqs.filter((r) => r.status === "sent").length} waiting for your price` : "Your quotes"}</h2></div></div>
          {openRfqs.map((r) => {
            const prev = latest(r.id);
            const late = r.dueDate && r.dueDate < today && r.status === "sent";
            return (
              <details key={r.id} id={`rfq-${r.id}`} className="rfq-card" open={r.status === "sent"}>
                <summary>
                  <span className="mono faint">{r.ref}</span>
                  <b style={{ flex: 1 }}>{r.title}</b>
                  {r.dueDate && <span className="faint" style={{ fontSize: 12, color: late ? "var(--bad)" : undefined }}>reply by {fmtDate(r.dueDate, false)}</span>}
                  <Badge s={r.status === "sent" ? "pending" : "issued"}>{r.status === "sent" ? "needs your price" : `quoted ${prev ? prev.currency + " " + Number(prev.total).toLocaleString("en-GB") : ""}`}</Badge>
                </summary>
                <div style={{ padding: "4px 18px 18px" }}>
                  {r.brief && <p className="muted" style={{ whiteSpace: "pre-wrap", marginBottom: 14 }}>{r.brief}</p>}
                  {r.items.some((i) => i.notes) && <ul className="hint" style={{ margin: "0 0 12px", paddingLeft: 18 }}>{r.items.filter((i) => i.notes).map((i, k) => <li key={k}>{i.description}: {i.notes}</li>)}</ul>}
                  <QuoteResponseForm requestId={r.id} items={r.items} previous={prev ? { lines: prev.lines, currency: prev.currency, validUntil: prev.validUntil, leadTimeDays: prev.leadTimeDays, notes: prev.notes } : undefined} />
                  {r.status === "sent" && <form action={declineQuote} className="row" style={{ marginTop: 10 }}><input type="hidden" name="requestId" value={r.id} /><input name="reason" placeholder="Can't quote? Tell us why (optional)" style={{ flex: 1 }} /><button className="btn ghost sm">Decline</button></form>}
                </div>
              </details>
            );
          })}
          {doneRfqs.length > 0 && <div className="faint" style={{ fontSize: 12.5, marginTop: 12 }}>Earlier: {doneRfqs.map((r) => `${r.ref} ${r.title} (${r.status})`).join(" · ")}</div>}
        </section>
      )}

      <div className="onb">
        <aside className="onb-steps">
          {steps.map((x, i) => <a key={x.id} href={`#${x.id}`} className={x.done ? "done" : next?.id === x.id ? "next" : ""}><span className="step-n">{x.done ? "✓" : i + 1}</span>{x.label}</a>)}
          <p className="hint" style={{ padding: "10px 4px 0" }}>Your progress saves as you go. Come back any time.</p>
        </aside>

        <div className="onb-body">
          <form action={saveSupplierProfile}>
            <section className="card" id="profile">
              <StepHead n={1} title="Your company" sub="How our producers and procurement team reach you." done={steps[0].done} />
              <div className="form-grid">
                <label className="f"><span>Company name</span><input name="name" defaultValue={s.name} /></label>
                <label className="f"><span>Website</span><input name="website" defaultValue={s.website ?? ""} placeholder="https://" /></label>
                <label className="f"><span>Bookings email</span><input name="email" type="email" defaultValue={s.email ?? ""} /></label>
                <label className="f"><span>Phone</span><input name="phone" defaultValue={s.phone ?? ""} placeholder="+971" /></label>
              </div>
            </section>

            <section className="card" id="services">
              <StepHead n={2} title="What you do and where" sub="Tap everything that applies. This is how we find you when we build a quote." done={steps[1].done} />
              <span className="readout">Services</span>
              <div className="chips" style={{ margin: "10px 0 20px" }}>
                {SUPPLIER_CATEGORIES.map((c) => <label key={c} className="chip check"><input type="checkbox" name="categories" value={c} defaultChecked={s.categories.includes(c)} />{c}</label>)}
              </div>
              <label className="f"><span>Cities and countries you cover</span><CoverageField initial={s.coverage.join(", ")} /></label>
              <div className="form-grid" style={{ marginTop: 16 }}>
                <label className="f full"><span>Capabilities</span><textarea name="capabilities" defaultValue={s.capabilities ?? ""} placeholder="Workshop size, crew numbers, kit you own, specialisms, lead times" /></label>
                <label className="f"><span>Portfolio link</span><input name="portfolioUrl" defaultValue={s.portfolioUrl ?? ""} placeholder="Website, Behance, Drive folder" /></label>
                <label className="f"><span>References</span><input name="references" defaultValue={s.references ?? ""} placeholder="Client, project, contact" /></label>
              </div>
            </section>

            <section className="card" id="compliance">
              <StepHead n={3} title="Licence and insurance" sub="Only Aristotle House procurement, production and finance can see these." done={steps[2].done} />
              <div className="form-grid">
                <label className="f"><span>Trade licence number</span><input name="tradeLicenceNo" defaultValue={s.tradeLicenceNo ?? ""} /></label>
                <label className="f"><span>Licence expiry</span><input type="date" name="tradeLicenceExpiry" defaultValue={s.tradeLicenceExpiry ?? ""} /></label>
                <label className="f"><span>Insurance provider</span><input name="insuranceProvider" defaultValue={s.insuranceProvider ?? ""} /></label>
                <label className="f"><span>Insurance expiry</span><input type="date" name="insuranceExpiry" defaultValue={s.insuranceExpiry ?? ""} /></label>
              </div>
              <div className="save-bar"><span className="faint" style={{ fontSize: 13 }}>Saves steps 1 to 3 together.</span><button className="btn primary sm">Save and continue</button></div>
            </section>
          </form>

          <section className="card" id="rates">
            <StepHead n={4} title="Your price list" sub="Add prices one at a time, or paste your whole price list from Excel. Producers pick from these when they build a quote." done={steps[3].done} />
            {expired.length > 0 && <div className="notice warn" style={{ marginBottom: 14 }}>{expired.length} of your prices {expired.length > 1 ? "have" : "has"} expired, so producers can't pick {expired.length > 1 ? "them" : "it"} for quotes. Open the price and update the date.</div>}
            <form action={addSupplierRate} className="row add-rate">
              <select name="category" defaultValue={s.categories[0] ?? SUPPLIER_CATEGORIES[0]} style={{ width: 160 }} aria-label="Category">{SUPPLIER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
              <input name="description" placeholder="What it is, e.g. Brand ambassador, 10-hour day" style={{ flex: 2, minWidth: 220 }} required aria-label="Description" />
              <select name="unit" style={{ width: 120 }} aria-label="Unit">{UNITS.map((x) => <option key={x} value={x}>per {x.replace("_", " ")}</option>)}</select>
              <input name="rate" placeholder="Price" inputMode="decimal" style={{ width: 110 }} required aria-label="Price" />
              <select name="currency" style={{ width: 84 }} aria-label="Currency"><option>AED</option><option>SAR</option><option>USD</option></select>
              <input type="date" name="validTo" style={{ width: 150 }} title="Valid until (optional)" aria-label="Valid until" />
              <button className="btn">Add price</button>
            </form>
            <details className="box" style={{ marginTop: 14 }} open={rates.length === 0}>
              <summary>Paste or upload your full price list</summary>
              <div style={{ marginTop: 12 }}><BulkPriceImport categories={SUPPLIER_CATEGORIES} defaultCategory={s.categories[0] ?? SUPPLIER_CATEGORIES[0]} /></div>
            </details>
            {byCat.map((g) => (
              <div key={g.c} style={{ marginTop: 20 }}>
                <div className="readout" style={{ marginBottom: 8 }}>{g.c} · {g.rows.length}</div>
                <div className="rate-list">
                  {g.rows.map((r) => (
                    <details key={r.id} className="rate">
                      <summary>
                        <span className="d">{r.description}</span>
                        <span className="faint">per {r.unit.replace("_", " ")}</span>
                        <span className="num p"><Money v={r.rate} c={r.currency} d={2} /></span>
                        <span className="faint" style={{ fontSize: 12, width: 110, textAlign: "right" }}>{r.validTo && r.validTo < today ? <span style={{ color: "var(--warn)" }}>expired {fmtDate(r.validTo, false)}</span> : r.validTo ? `until ${fmtDate(r.validTo, false)}` : "no expiry"}</span>
                        <span className="btn ghost sm">Edit</span>
                      </summary>
                      <div className="row" style={{ padding: "4px 14px 14px" }}>
                        <form action={updateSupplierRate} className="row" style={{ flex: 1 }}>
                          <input type="hidden" name="id" value={r.id} />
                          <select name="category" defaultValue={r.category} style={{ width: 150 }}>{SUPPLIER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
                          <input name="description" defaultValue={r.description} style={{ flex: 2, minWidth: 200 }} />
                          <select name="unit" defaultValue={r.unit} style={{ width: 120 }}>{UNITS.map((x) => <option key={x} value={x}>per {x.replace("_", " ")}</option>)}</select>
                          <input name="rate" defaultValue={Number(r.rate).toFixed(2)} inputMode="decimal" style={{ width: 110 }} />
                          <input type="date" name="validTo" defaultValue={r.validTo ?? ""} style={{ width: 150 }} />
                          <button className="btn sm">Update</button>
                        </form>
                        <form action={deleteSupplierRate}><input type="hidden" name="id" value={r.id} /><button className="btn danger sm">Remove</button></form>
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="card" id="documents">
            <StepHead n={5} title="Documents" sub="Trade licence, insurance certificate, company profile or portfolio. PDF or images, up to 10 MB each." done={steps[4].done} />
            {docs.length > 0 && <ul className="doc-list">{docs.map((f) => <li key={f.id}><span className="doc-ic">{(f.name.split(".").pop() ?? "").slice(0, 4).toUpperCase()}</span><a className="link" href={`/api/files/${f.id}`} target="_blank">{f.name}</a><span className="faint" style={{ marginLeft: "auto", fontSize: 12 }}>{fmtDate(f.createdAt)}</span></li>)}</ul>}
            <form action={uploadSupplierDocument} className="row" style={{ marginTop: 12 }}>
              <select name="docKind" style={{ width: 190 }} aria-label="Document type"><option value="licence">Trade licence</option><option value="insurance">Insurance certificate</option><option value="portfolio">Portfolio or profile</option><option value="other">Other</option></select>
              <input type="file" name="file" required style={{ flex: 1 }} />
              <button className="btn">Upload</button>
            </form>
          </section>

          <section className="card" id="submit">
            <StepHead n={6} title={s.onboardingSubmittedAt ? "Submitted" : "Submit for review"} sub={s.onboardingSubmittedAt ? `Sent ${fmtDate(s.onboardingSubmittedAt)}. You can keep your prices up to date here at any time.` : "Our procurement team checks your details, usually within two working days."} done={steps[5].done} />
            {!s.onboardingSubmittedAt && (missing.length ? <div className="notice warn" style={{ marginBottom: 14 }}>Before you submit, add: {missing.join(", ")}.</div> : <div className="notice good" style={{ marginBottom: 14 }}>Everything we need is here.</div>)}
            {!s.onboardingSubmittedAt && <form action={submitOnboarding}><button className="btn primary" style={{ height: 44, padding: "0 22px" }}>Submit for review</button></form>}
          </section>
          <p className="faint" style={{ fontSize: 12 }}>Quote requests, purchase orders and invoices will appear here as those features go live.</p>
        </div>
      </div>
    </>
  );
}
