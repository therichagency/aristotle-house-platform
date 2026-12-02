import Link from "next/link";
import { asc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { PageHead, Initials, Badge, fmtDate } from "@/components/ui";

export const metadata = { title: "Contacts" };

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:view");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const rows = await db.select({
    c: schema.contacts, a: schema.accounts,
    deals: sql<number>`(select count(*)::int from opportunities o where o.primary_contact_id = "contacts"."id")`,
    last: sql<string | null>`(select max(occurred_at) from activities x where x.entity_type = 'contact' and x.entity_id = "contacts"."id")`,
  }).from(schema.contacts).innerJoin(schema.accounts, eq(schema.accounts.id, schema.contacts.accountId))
    .where(q ? or(ilike(schema.contacts.name, `%${q}%`), ilike(schema.contacts.email, `%${q}%`), ilike(schema.accounts.name, `%${q}%`), ilike(schema.contacts.title, `%${q}%`)) : undefined)
    .orderBy(asc(schema.contacts.name));
  const list = rows.filter((r) => sp.role === "dm" ? r.c.isDecisionMaker : sp.role === "proc" ? r.c.isProcurement : true);
  return (
    <>
      <PageHead kicker="CRM" title="Contacts">
        <div className="seg">
          <Link className={`btn ${!sp.role ? "on" : ""}`} href={`/app/contacts${q ? `?q=${encodeURIComponent(q)}` : ""}`}>Everyone</Link>
          <Link className={`btn ${sp.role === "dm" ? "on" : ""}`} href={`/app/contacts?role=dm${q ? `&q=${encodeURIComponent(q)}` : ""}`}>Decision makers</Link>
          <Link className={`btn ${sp.role === "proc" ? "on" : ""}`} href={`/app/contacts?role=proc${q ? `&q=${encodeURIComponent(q)}` : ""}`}>Procurement</Link>
        </div>
        <a className="btn" href="/api/export/contacts">Export CSV</a>
      </PageHead>
      <form className="row" style={{ marginBottom: 16 }}>
        <input name="q" defaultValue={q} placeholder="Search by name, email, company or title" style={{ maxWidth: 420 }} />
        {sp.role && <input type="hidden" name="role" value={sp.role} />}
        <button className="btn">Search</button>
      </form>
      <div className="contact-grid">
        {list.map(({ c, a, deals, last }) => (
          <Link key={c.id} href={`/app/contacts/${c.id}`} className="contact-card">
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <Initials name={c.name} />
              <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{c.name}</div><div className="faint" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title ?? "No title"} · {a.name}</div></div>
            </div>
            <div className="row" style={{ gap: 6, marginTop: 12 }}>
              {c.isDecisionMaker && <Badge s="violet">decision maker</Badge>}
              {c.isProcurement && <Badge s="pink">procurement</Badge>}
              {c.userId && <Badge s="good">portal access</Badge>}
            </div>
            <div className="row between faint" style={{ fontSize: 12, marginTop: 12 }}><span>{c.email ?? "no email"}</span><span>{deals} deal{deals === 1 ? "" : "s"}{last ? ` · ${fmtDate(last, false)}` : ""}</span></div>
          </Link>
        ))}
      </div>
      {!list.length && <div className="empty">No contacts match. Add contacts from an account page.</div>}
    </>
  );
}
