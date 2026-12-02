import { desc, asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can, assertCan, roleLabels, matrixFor, type Role } from "@/lib/permissions";
import { getOrg } from "@/lib/org";
import { emailProvider } from "@/lib/email";
import { saveOrgSettings, inviteInternalUser, updateUser } from "@/app/actions/admin";
import { PageHead, Badge, fmtDateTime, OkNote, ErrorNote } from "@/components/ui";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireInternal();
  if (!can(u, "settings:manage")) assertCan(u, "audit:view");
  const sp = await searchParams;
  const org = await getOrg(); const s = org.settings;
  const users = (await db.select().from(schema.users).orderBy(asc(schema.users.name))).filter((x) => x.kind === "internal");
  const externals = (await db.select().from(schema.users)).filter((x) => x.kind !== "internal");
  const log = await db.select({ a: schema.auditLog, by: schema.users }).from(schema.auditLog).leftJoin(schema.users, (await import("drizzle-orm")).eq(schema.users.id, schema.auditLog.actorId)).orderBy(desc(schema.auditLog.at)).limit(60);
  const admin = can(u, "settings:manage");
  const roles = Object.keys(roleLabels) as Role[];
  const caps = [...new Set(roles.flatMap((r) => matrixFor(r)))];
  return (
    <>
      <PageHead kicker="Organisation" title="Settings" />
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      {admin && (() => {
        const demo = [...users, ...externals].filter((x) => x.email.endsWith(".demo")).length;
        const items = [
          { ok: !!emailProvider(), t: "Email sending", d: emailProvider() ? `Connected via ${emailProvider() === "resend" ? "Resend" : "Postmark"}. Invitations, quote requests and alerts go out by email.` : "Not connected. Add RESEND_API_KEY (or POSTMARK_SERVER_TOKEN) and EMAIL_FROM in Vercel. Until then, invitation links show on screen and alerts are in-app only." },
          { ok: !!process.env.APP_URL, t: "Public web address", d: process.env.APP_URL ? `Links in emails point to ${process.env.APP_URL}.` : "APP_URL isn't set, so links use the Vercel address. Set it when you add your own domain." },
          { ok: demo === 0, t: "Demo data removed", d: demo ? `${demo} demo logins still active. Run npm run go-live with your details to clear the demo and create your Leadership login.` : "No demo logins." },
          { ok: process.env.STORAGE_DRIVER === "blob", t: "Private file storage", d: process.env.STORAGE_DRIVER === "blob" ? "Files are stored privately in Vercel Blob." : "Files are stored on the local disk (development only)." },
        ];
        return (
          <div className="card golive" style={{ marginBottom: 16 }}>
            <div className="card-head"><h2>Go-live checklist</h2><span className="faint" style={{ fontSize: 12 }}>{items.filter((i) => i.ok).length} of {items.length} done</span></div>
            <div className="grid g2">{items.map((i) => <div key={i.t} className={`gl ${i.ok ? "ok" : ""}`}><span className="gl-ic">{i.ok ? "✓" : "!"}</span><div><b>{i.t}</b><p className="faint" style={{ fontSize: 12.5, margin: "3px 0 0" }}>{i.d}</p></div></div>)}</div>
          </div>
        );
      })()}
      {admin && (
        <div className="grid g2">
          <form action={saveOrgSettings} className="card">
            <div className="card-head"><h2>Commercial and brand</h2><button className="btn primary sm">Save</button></div>
            <div className="form-grid">
              <label className="f"><span>Operating currency</span><input name="currency" defaultValue={s.currency} /></label>
              <label className="f"><span>Other currencies</span><input name="currencies" defaultValue={s.currencies.join(", ")} /></label>
              <label className="f"><span>1 SAR in {s.currency}</span><input name="fx_SAR" defaultValue={s.fxRates?.SAR ?? "0.9793"} /></label>
              <label className="f"><span>1 USD in {s.currency}</span><input name="fx_USD" defaultValue={s.fxRates?.USD ?? "3.6725"} /></label>
              <label className="f"><span>Tax name</span><input name="taxName" defaultValue={s.taxName} /></label>
              <label className="f"><span>Default tax rate %</span><input name="taxRatePct" defaultValue={s.taxRatePct} /></label>
              <label className="f"><span>Minimum margin before approval %</span><input name="lowMarginPct" defaultValue={s.lowMarginPct} /></label>
              <label className="f"><span>Maximum discount before approval %</span><input name="maxDiscountPct" defaultValue={s.maxDiscountPct} /></label>
              <label className="f"><span>Time zone</span><input name="timezone" defaultValue={s.timezone} /></label>
              <label className="f"><span>Text font</span><input name="textFont" defaultValue={s.brand.textFont} /></label>
              <label className="f"><span>Proposal number prefix</span><input name="numProposal" defaultValue={s.numbering.proposal} /></label>
              <label className="f"><span>Project number prefix</span><input name="numProject" defaultValue={s.numbering.project} /></label>
              <label className="f"><span>Brand name</span><input name="brandName" defaultValue={s.brand.name} /></label>
              <label className="f"><span>Proposal footer</span><input name="proposalFooter" defaultValue={s.brand.proposalFooter} /></label>
            </div>
            <p className="hint" style={{ marginTop: 10 }}>Brand marks and imagery live in <code>public/brand</code>; replacing those files updates the app, portals and proposals without code changes.</p>
          </form>
          <div className="card">
            <h2 style={{ marginBottom: 12 }}>Team</h2>
            <table className="t"><tbody>{users.map((x) => (
              <tr key={x.id}><td colSpan={3} style={{ padding: 0 }}>
                <form action={updateUser} className="row" style={{ padding: "6px 8px" }}>
                  <input type="hidden" name="userId" value={x.id} />
                  <span style={{ flex: 1 }}>{x.name}<div className="faint" style={{ fontSize: 11 }}>{x.email}</div></span>
                  <select name="role" defaultValue={x.role ?? "producer"} style={{ width: 150 }}>{roles.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}</select>
                  <label className="row" style={{ gap: 4, fontSize: 12 }}><input type="checkbox" name="isActive" defaultChecked={x.isActive} />Active</label>
                  <button className="btn ghost sm">Save</button>
                </form>
              </td></tr>
            ))}</tbody></table>
            <form action={inviteInternalUser} className="row" style={{ marginTop: 12 }}>
              <input name="name" placeholder="Name" required style={{ flex: 1 }} /><input name="email" type="email" placeholder="Email" required style={{ flex: 1 }} />
              <select name="role" style={{ width: 140 }}>{roles.map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}</select>
              <button className="btn">Invite</button>
            </form>
            <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>{externals.length} external portal users (clients and suppliers), each limited to records explicitly shared with them.</p>
          </div>
        </div>
      )}
      <div className="card" style={{ marginTop: 16, overflowX: "auto" }}>
        <h2 style={{ marginBottom: 12 }}>Role permissions</h2>
        <table className="t"><thead><tr><th>Capability</th>{roles.map((r) => <th key={r} className="right">{roleLabels[r]}</th>)}</tr></thead>
          <tbody>{caps.map((c) => <tr key={c}><td className="mono">{c}</td>{roles.map((r) => <td key={r} className="right">{matrixFor(r).includes(c) ? "✓" : <span className="faint">-</span>}</td>)}</tr>)}</tbody></table>
        <p className="hint" style={{ marginTop: 8 }}>Enforced on the server for every page, action, search, export and file download. Clients see only proposal versions they're named on; suppliers see only their own record.</p>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginBottom: 12 }}>Audit log</h2>
        <table className="t"><tbody>{log.map(({ a, by }) => <tr key={a.id}><td className="nowrap faint" style={{ fontSize: 12, width: 170 }}>{fmtDateTime(a.at)}</td><td style={{ width: 160 }}>{by?.name ?? "System"}</td><td><Badge s="violet">{a.action}</Badge></td><td style={{ fontSize: 13 }}>{a.summary}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
