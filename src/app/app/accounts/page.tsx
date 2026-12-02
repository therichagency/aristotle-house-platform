import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { PageHead, Badge, OkNote } from "@/components/ui";

export const metadata = { title: "Accounts" };

export default async function Accounts({ searchParams }: { searchParams: Promise<{ ok?: string; q?: string; kind?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:view");
  const sp = await searchParams;
  const rows = await db.select({
    a: schema.accounts, owner: schema.users.name,
    contacts: sql<number>`(select count(*) from contacts c where c.account_id = "accounts"."id")`,
    opps: sql<number>`(select count(*) from opportunities o where o.account_id = "accounts"."id" and o.stage_key not in ('won','lost'))`,
    parent: sql<string | null>`(select p.name from accounts p where p.id = "accounts"."parent_account_id")`,
  }).from(schema.accounts).leftJoin(schema.users, eq(schema.users.id, schema.accounts.ownerId)).orderBy(asc(schema.accounts.name));
  const q = (sp.q ?? "").toLowerCase();
  const list = rows.filter((r) => (!q || r.a.name.toLowerCase().includes(q)) && (!sp.kind || r.a.kind === sp.kind));
  return (
    <>
      <PageHead kicker="CRM" title="Accounts">
        {can(u, "accounts:edit") && <Link className="btn" href="/app/accounts/duplicates">Review duplicates</Link>}
        {can(u, "accounts:edit") && <Link className="btn" href="/app/accounts/import">Import CSV</Link>}
        {can(u, "accounts:export") && <a className="btn" href="/api/export/accounts">Export CSV</a>}
        {can(u, "accounts:edit") && <Link className="btn primary" href="/app/accounts/new">New account</Link>}
      </PageHead>
      <OkNote m={sp.ok} />
      <form className="row" style={{ marginBottom: 14 }}>
        <input name="q" defaultValue={sp.q} placeholder="Filter by name" style={{ maxWidth: 280 }} />
        <select name="kind" defaultValue={sp.kind ?? ""} style={{ maxWidth: 160 }}><option value="">All types</option><option value="prospect">Prospect</option><option value="client">Client</option><option value="agency">Agency</option><option value="partner">Partner</option></select>
        <button className="btn">Filter</button>
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Account</th><th>Type</th><th>Parent</th><th>Industry</th><th>City</th><th>Owner</th><th className="right">Contacts</th><th className="right">Open deals</th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.a.id}>
              <td><Link className="link" href={`/app/accounts/${r.a.id}`}>{r.a.name}</Link></td>
              <td><Badge s={r.a.kind} /></td><td className="muted">{r.parent ?? "-"}</td><td className="muted">{r.a.industry ?? "-"}</td>
              <td className="muted">{r.a.city ?? "-"}</td><td>{r.owner ?? "-"}</td><td className="right num">{r.contacts}</td><td className="right num">{r.opps}</td>
            </tr>
          ))}</tbody>
        </table>
        {!list.length && <div className="empty">No accounts match.</div>}
      </div>
    </>
  );
}
