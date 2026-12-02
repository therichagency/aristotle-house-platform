import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { SUPPLIER_CATEGORIES } from "@/lib/org";
import { PageHead, Badge } from "@/components/ui";

export const metadata = { title: "Suppliers" };

export default async function Suppliers({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; city?: string; status?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "supplier:view");
  const sp = await searchParams;
  const rows = await db.select({ s: schema.suppliers, rates: sql<number>`(select count(*) from supplier_rates r where r.supplier_id = "suppliers"."id")`,
    jobs: sql<number>`(select count(distinct e.opportunity_id) from estimate_lines l join estimate_options eo on eo.id = l.option_id join estimates e on e.id = eo.estimate_id where l.supplier_id = "suppliers"."id")` })
    .from(schema.suppliers).orderBy(asc(schema.suppliers.name));
  const q = (sp.q ?? "").toLowerCase(); const city = (sp.city ?? "").toLowerCase();
  const list = rows.filter(({ s }) =>
    (!q || s.name.toLowerCase().includes(q) || (s.capabilities ?? "").toLowerCase().includes(q)) &&
    (!sp.cat || s.categories.includes(sp.cat)) && (!city || s.coverage.some((c) => c.toLowerCase().includes(city))) &&
    (!sp.status || s.status === sp.status));
  const soon = (d: string | null) => d && new Date(d).getTime() - Date.now() < 30 * 864e5;
  const showSensitive = can(u, "supplier:sensitive");
  return (
    <>
      <PageHead kicker="Procurement" title="Supplier directory">
        <a className="btn" href="/api/export/suppliers">Export CSV</a>
        {can(u, "supplier:manage") && <Link className="btn primary" href="/app/suppliers/new">Invite supplier</Link>}
      </PageHead>
      <form className="row" style={{ marginBottom: 14 }}>
        <input name="q" defaultValue={sp.q} placeholder="Name or capability" style={{ maxWidth: 240 }} />
        <select name="cat" defaultValue={sp.cat ?? ""} style={{ maxWidth: 200 }}><option value="">All categories</option>{SUPPLIER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <input name="city" defaultValue={sp.city} placeholder="Coverage (e.g. Dubai)" style={{ maxWidth: 200 }} />
        <select name="status" defaultValue={sp.status ?? ""} style={{ maxWidth: 160 }}><option value="">Any status</option><option value="approved">Approved</option><option value="pending">Pending review</option><option value="invited">Invited</option><option value="suspended">Suspended</option></select>
        <button className="btn">Filter</button>
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Supplier</th><th>Status</th><th>Categories</th><th>Coverage</th><th className="right">Rates</th><th className="right">Jobs</th><th className="right">Score</th>{showSensitive && <th>Compliance</th>}</tr></thead>
          <tbody>{list.map(({ s, rates, jobs }) => (
            <tr key={s.id}>
              <td><Link className="link" href={`/app/suppliers/${s.id}`}>{s.name}</Link><div className="faint" style={{ fontSize: 12 }}>{s.capabilities?.slice(0, 70)}</div></td>
              <td><Badge s={s.status} /></td>
              <td className="muted" style={{ fontSize: 12 }}>{s.categories.join(", ")}</td>
              <td className="muted" style={{ fontSize: 12 }}>{s.coverage.join(", ")}</td>
              <td className="right num">{rates}</td><td className="right num">{jobs}</td>
              <td className="right num">{s.performanceScore ?? "-"}</td>
              {showSensitive && <td>{soon(s.insuranceExpiry) ? <Badge s="warn">insurance expiring</Badge> : soon(s.tradeLicenceExpiry) ? <Badge s="warn">licence expiring</Badge> : s.insuranceExpiry ? <Badge s="good">current</Badge> : <span className="faint">-</span>}</td>}
            </tr>
          ))}</tbody>
        </table>
        {!list.length && <div className="empty">No suppliers match. Availability filtering arrives with supplier bookings in Phase 2.</div>}
      </div>
    </>
  );
}
