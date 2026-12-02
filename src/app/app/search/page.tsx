import Link from "next/link";
import { ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PageHead, Badge } from "@/components/ui";

export const metadata = { title: "Search" };

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireInternal();
  const q = ((await searchParams).q ?? "").trim();
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const empty = { accounts: [], contacts: [], opps: [], projects: [], suppliers: [] };
  const r = q.length < 2 ? empty : {
    accounts: can(u, "accounts:view") ? await db.select().from(schema.accounts).where(ilike(schema.accounts.name, like)).limit(20) : [],
    contacts: can(u, "accounts:view") ? await db.select().from(schema.contacts).where(or(ilike(schema.contacts.name, like), ilike(schema.contacts.email, like))).limit(20) : [],
    opps: can(u, "pipeline:view") ? await db.select().from(schema.opportunities).where(or(ilike(schema.opportunities.title, like), ilike(schema.opportunities.ref, like))).limit(20) : [],
    projects: can(u, "project:view") ? await db.select().from(schema.projects).where(or(ilike(schema.projects.name, like), ilike(schema.projects.ref, like))).limit(20) : [],
    suppliers: can(u, "supplier:view") ? await db.select().from(schema.suppliers).where(ilike(schema.suppliers.name, like)).limit(20) : [],
  };
  const total = Object.values(r).reduce((a, x) => a + x.length, 0);
  return (
    <>
      <PageHead kicker="Search" title={q ? `Results for "${q}"` : "Search"} />
      {q.length < 2 && <div className="empty">Type at least two characters.</div>}
      {q.length >= 2 && !total && <div className="empty">Nothing found.</div>}
      <div className="grid g2">
        {r.accounts.length > 0 && <div className="card"><h3>Accounts</h3><ul className="list-plain">{r.accounts.map((a) => <li key={a.id}><Link className="link" href={`/app/accounts/${a.id}`}>{a.name}</Link> <Badge s={a.kind} /></li>)}</ul></div>}
        {r.contacts.length > 0 && <div className="card"><h3>Contacts</h3><ul className="list-plain">{r.contacts.map((c) => <li key={c.id}><Link className="link" href={`/app/accounts/${c.accountId}`}>{c.name}</Link> <span className="faint">{c.email}</span></li>)}</ul></div>}
        {r.opps.length > 0 && <div className="card"><h3>Opportunities</h3><ul className="list-plain">{r.opps.map((o) => <li key={o.id}><Link className="link" href={`/app/opportunities/${o.id}`}>{o.ref} {o.title}</Link></li>)}</ul></div>}
        {r.projects.length > 0 && <div className="card"><h3>Projects</h3><ul className="list-plain">{r.projects.map((p) => <li key={p.id}><Link className="link" href={`/app/projects/${p.id}`}>{p.ref} {p.name}</Link></li>)}</ul></div>}
        {r.suppliers.length > 0 && <div className="card"><h3>Suppliers</h3><ul className="list-plain">{r.suppliers.map((s) => <li key={s.id}><Link className="link" href={`/app/suppliers/${s.id}`}>{s.name}</Link> <Badge s={s.status} /></li>)}</ul></div>}
      </div>
    </>
  );
}
