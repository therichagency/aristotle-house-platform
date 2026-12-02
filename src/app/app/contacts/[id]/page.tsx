import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { getInternalUsers, getStages } from "@/lib/org";
import { addActivity, updateContact } from "@/app/actions/crm";
import { PageHead, Badge, Money, fmtDate, fmtDateTime, OkNote, Initials } from "@/components/ui";
import { FollowUps } from "@/components/FollowUps";

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:view");
  const { id } = await params; const sp = await searchParams;
  const [row] = await db.select({ c: schema.contacts, a: schema.accounts }).from(schema.contacts).innerJoin(schema.accounts, eq(schema.accounts.id, schema.contacts.accountId)).where(eq(schema.contacts.id, id));
  if (!row) notFound();
  const { c, a } = row;
  const stages = await getStages();
  const people = await getInternalUsers();
  const deals = await db.select().from(schema.opportunities).where(eq(schema.opportunities.primaryContactId, id)).orderBy(desc(schema.opportunities.createdAt));
  const acts = await db.select({ x: schema.activities, by: schema.users }).from(schema.activities).leftJoin(schema.users, eq(schema.users.id, schema.activities.authorId)).where(and(eq(schema.activities.entityType, "contact"), eq(schema.activities.entityId, id))).orderBy(desc(schema.activities.occurredAt));
  const editable = can(u, "accounts:edit");
  const back = `/app/contacts/${id}`;
  return (
    <>
      <PageHead kicker={<><Link href="/app/contacts">Contacts</Link> · <Link href={`/app/accounts/${a.id}`}>{a.name}</Link></> } title={<span className="row" style={{ gap: 14 }}><Initials name={c.name} />{c.name}</span>}>
        {c.email && <a className="btn" href={`mailto:${c.email}`}>Email</a>}
        {c.phone && <a className="btn" href={`tel:${c.phone.replace(/\s/g, "")}`}>Call</a>}
        {c.phone && <a className="btn" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`} target="_blank">WhatsApp</a>}
      </PageHead>
      <OkNote m={sp.ok} />
      <div className="split">
        <div>
          <FollowUps entityType="contact" entityId={id} back={back} people={people} meId={u.id} />
          <div className="card">
            <div className="card-head"><h3>Deals</h3></div>
            {!deals.length && <p className="faint">Not the primary contact on any deal yet.</p>}
            <table className="t"><tbody>{deals.map((o) => <tr key={o.id}><td><Link className="link" href={`/app/opportunities/${o.id}`}>{o.title}</Link><div className="faint mono" style={{ fontSize: 11 }}>{o.ref}</div></td><td><Badge s={o.stageKey}>{stages.find((s) => s.key === o.stageKey)?.name}</Badge></td><td className="right"><Money v={o.value} /></td></tr>)}</tbody></table>
          </div>
          <div className="card">
            <div className="card-head"><h3>Timeline</h3></div>
            <form action={addActivity} className="composer">
              <input type="hidden" name="entityType" value="contact" /><input type="hidden" name="entityId" value={id} /><input type="hidden" name="back" value={back} />
              <div className="chips">{["note", "call", "email", "meeting"].map((k, i) => <label key={k} className="chip check" style={{ height: 28, fontSize: 12 }}><input type="radio" name="kind" value={k} defaultChecked={i === 0} />{k[0].toUpperCase() + k.slice(1)}</label>)}</div>
              <div className="row"><input name="body" placeholder={`Log a conversation with ${c.name.split(" ")[0]}`} style={{ flex: 1 }} /><button className="btn">Log</button></div>
            </form>
            <ol className="timeline">{acts.map(({ x, by }) => <li key={x.id} className={`k-${x.kind}`}><span className="tl-ic">{x.kind[0].toUpperCase()}</span><div><div>{x.body}</div><div className="faint" style={{ fontSize: 11.5 }}>{by?.name ?? "System"} · {fmtDateTime(x.occurredAt)}</div></div></li>)}</ol>
            {!acts.length && <p className="faint" style={{ fontSize: 13 }}>No conversations logged yet.</p>}
          </div>
        </div>
        <div>
          <form action={updateContact} className="card">
            <input type="hidden" name="id" value={id} />
            <div className="card-head"><h3>Details</h3>{editable && <button className="btn primary sm">Save</button>}</div>
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <label className="f"><span>Name</span><input name="name" defaultValue={c.name} required /></label>
              <label className="f"><span>Job title</span><input name="title" defaultValue={c.title ?? ""} /></label>
              <label className="f"><span>Email</span><input name="email" type="email" defaultValue={c.email ?? ""} /></label>
              <label className="f"><span>Phone</span><input name="phone" defaultValue={c.phone ?? ""} /></label>
              <label className="row" style={{ gap: 8, fontSize: 13 }}><input type="checkbox" name="isDecisionMaker" defaultChecked={c.isDecisionMaker} /> Decision maker</label>
              <label className="row" style={{ gap: 8, fontSize: 13 }}><input type="checkbox" name="isProcurement" defaultChecked={c.isProcurement} /> Procurement</label>
            </fieldset>
          </form>
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Company</h3>
            <Link className="link" href={`/app/accounts/${a.id}`} style={{ fontWeight: 600 }}>{a.name}</Link>
            <div className="faint" style={{ fontSize: 12.5 }}>{[a.industry, a.city].filter(Boolean).join(" · ")}</div>
            <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>{c.userId ? "Has client portal access." : "No portal access yet. Invite from the proposal or project page."} Added {fmtDate(c.createdAt)}.</p>
          </div>
        </div>
      </div>
    </>
  );
}
