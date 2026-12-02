import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { setSupplierStatus, updateSupplierInternal } from "@/app/actions/suppliers";
import { PageHead, Badge, Money, fmtDate, fmtDateTime } from "@/components/ui";
import { NamedButton } from "@/components/NamedButton";

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ invite?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "supplier:view");
  const { id } = await params; const sp = await searchParams;
  const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, id));
  if (!s) notFound();
  const sens = can(u, "supplier:sensitive");
  const manage = can(u, "supplier:manage");
  const [rates, users, docs, invites, log] = await Promise.all([
    db.select().from(schema.supplierRates).where(eq(schema.supplierRates.supplierId, id)),
    db.select({ u: schema.users }).from(schema.supplierUsers).innerJoin(schema.users, eq(schema.users.id, schema.supplierUsers.userId)).where(eq(schema.supplierUsers.supplierId, id)),
    db.select().from(schema.files).where(and(eq(schema.files.ownerType, "supplier"), eq(schema.files.ownerId, id))),
    db.select().from(schema.invitations).where(eq(schema.invitations.supplierId, id)).orderBy(desc(schema.invitations.createdAt)),
    db.select().from(schema.auditLog).where(and(eq(schema.auditLog.entityType, "supplier"), eq(schema.auditLog.entityId, id))).orderBy(desc(schema.auditLog.at)).limit(20),
  ]);
  return (
    <>
      <PageHead kicker="Supplier" title={s.name}>
        <Badge s={s.status} />
        {manage && s.status !== "approved" && <form action={setSupplierStatus}><input type="hidden" name="id" value={id} /><NamedButton name="status" value="approved" className="btn primary">Approve</NamedButton></form>}
        {manage && s.status === "approved" && <form action={setSupplierStatus}><input type="hidden" name="id" value={id} /><NamedButton name="status" value="suspended" className="btn danger">Suspend</NamedButton></form>}
        {manage && s.status === "suspended" && <form action={setSupplierStatus}><input type="hidden" name="id" value={id} /><NamedButton name="status" value="approved" className="btn">Reinstate</NamedButton></form>}
      </PageHead>
      {sp.invite && <div className="notice good" style={{ marginBottom: 16 }}>Invitation created. Email sending is not connected yet, so send this onboarding link to the supplier yourself: <code>{decodeURIComponent(sp.invite)}</code></div>}
      <div className="split">
        <div>
          <div className="card">
            <h2 style={{ marginBottom: 12 }}>Profile</h2>
            <div className="grid g2">
              <div><div className="readout">Categories</div>{s.categories.join(", ") || "-"}</div>
              <div><div className="readout">Coverage</div>{s.coverage.join(", ") || "-"}</div>
              <div><div className="readout">Contact</div>{s.email} {s.phone && `· ${s.phone}`}</div>
              <div><div className="readout">Website</div>{s.website ?? "-"}</div>
              <div style={{ gridColumn: "1/-1" }}><div className="readout">Capabilities</div>{s.capabilities ?? "-"}</div>
              <div style={{ gridColumn: "1/-1" }}><div className="readout">References</div>{s.references ?? "-"}</div>
            </div>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 12 }}>Rates</h2>
            <table className="t"><thead><tr><th>Category</th><th>Description</th><th>Unit</th><th className="right">Rate</th><th>Valid to</th></tr></thead>
              <tbody>{rates.map((r) => <tr key={r.id}><td>{r.category}</td><td>{r.description}</td><td>{r.unit.replace("_", " ")}</td><td className="right"><Money v={r.rate} c={r.currency} d={2} /></td><td>{fmtDate(r.validTo)}</td></tr>)}</tbody></table>
            {!rates.length && <div className="empty">No rates submitted yet.</div>}
          </div>
          {sens && (
            <div className="card">
              <h2 style={{ marginBottom: 12 }}>Compliance <span className="faint" style={{ fontSize: 12 }}>restricted</span></h2>
              <div className="grid g2">
                <div><div className="readout">Trade licence</div>{s.tradeLicenceNo ?? "-"} · expires {fmtDate(s.tradeLicenceExpiry)}</div>
                <div><div className="readout">Insurance</div>{s.insuranceProvider ?? "-"} · expires {fmtDate(s.insuranceExpiry)}</div>
              </div>
              <ul className="list-plain" style={{ marginTop: 12 }}>{docs.map((f) => <li key={f.id}><a className="link" href={`/api/files/${f.id}`} target="_blank">{f.name}</a></li>)}</ul>
            </div>
          )}
        </div>
        <div>
          <form action={updateSupplierInternal} className="card stack">
            <input type="hidden" name="id" value={id} />
            <h3>Internal only</h3>
            <label className="f"><span>Performance score (0 to 10)</span><input name="performanceScore" defaultValue={s.performanceScore ?? ""} disabled={!manage} /></label>
            <label className="f"><span>Notes</span><textarea name="internalNotes" defaultValue={s.internalNotes ?? ""} disabled={!manage} /></label>
            {manage && <button className="btn sm">Save</button>}
          </form>
          <div className="card">
            <h3>Portal users</h3>
            <ul className="list-plain">{users.map(({ u: x }) => <li key={x.id}>{x.name} <span className="faint">{x.email}</span></li>)}</ul>
            {invites.map((i) => <div key={i.id} className="faint" style={{ fontSize: 12 }}>Invite to {i.email}: {i.acceptedAt ? `accepted ${fmtDate(i.acceptedAt)}` : `open until ${fmtDate(i.expiresAt)}`}</div>)}
            {s.onboardingSubmittedAt && <div style={{ marginTop: 8 }}><Badge s="pink">onboarding submitted {fmtDate(s.onboardingSubmittedAt)}</Badge></div>}
          </div>
          <div className="card"><h3>History</h3><ul className="list-plain">{log.map((l) => <li key={l.id} style={{ fontSize: 13 }}>{l.summary}<div className="faint" style={{ fontSize: 11 }}>{fmtDateTime(l.at)}</div></li>)}</ul></div>
        </div>
      </div>
    </>
  );
}
