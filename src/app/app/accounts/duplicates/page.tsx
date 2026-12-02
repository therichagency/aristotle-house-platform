import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { mergeAccounts, mergeContacts } from "@/app/actions/crm";
import { PageHead, OkNote } from "@/components/ui";

const norm = (s: string) => s.toLowerCase().replace(/\b(llc|fz|fze|fzco|ltd|limited|inc|co|company|group|the)\b/g, "").replace(/[^a-z0-9]/g, "");

export default async function Duplicates({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const sp = await searchParams;
  const accounts = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.createdAt));
  const contacts = await db.select().from(schema.contacts).orderBy(asc(schema.contacts.createdAt));
  const accGroups = new Map<string, typeof accounts>();
  for (const a of accounts) { const k = norm(a.name); accGroups.set(k, [...(accGroups.get(k) ?? []), a]); }
  const conGroups = new Map<string, typeof contacts>();
  for (const c of contacts) { const k = c.email ? c.email.toLowerCase() : `${c.accountId}:${norm(c.name)}`; conGroups.set(k, [...(conGroups.get(k) ?? []), c]); }
  const accDupes = [...accGroups.values()].filter((g) => g.length > 1);
  const conDupes = [...conGroups.values()].filter((g) => g.length > 1);
  return (
    <>
      <PageHead kicker="Accounts" title="Duplicate review" />
      <OkNote m={sp.ok} />
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Accounts with matching names</h2>
        {!accDupes.length && <div className="empty">No likely duplicate accounts.</div>}
        {accDupes.map((g) => (
          <div key={g[0].id} className="row between" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{g.map((a) => a.name).join("  ·  ")}</span>
            <form action={mergeAccounts} className="row"><input type="hidden" name="keepId" value={g[0].id} /><input type="hidden" name="dropId" value={g[1].id} /><button className="btn sm">Merge "{g[1].name}" into "{g[0].name}"</button></form>
          </div>
        ))}
      </div>
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Contacts with matching email or name</h2>
        {!conDupes.length && <div className="empty">No likely duplicate contacts.</div>}
        {conDupes.map((g) => (
          <div key={g[0].id} className="row between" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{g.map((c) => `${c.name} <${c.email ?? "no email"}>`).join("  ·  ")}</span>
            <form action={mergeContacts}><input type="hidden" name="keepId" value={g[0].id} /><input type="hidden" name="dropId" value={g[1].id} /><button className="btn sm">Merge</button></form>
          </div>
        ))}
      </div>
    </>
  );
}
