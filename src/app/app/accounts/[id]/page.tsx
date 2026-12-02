import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { getInternalUsers, getStages } from "@/lib/org";
import { FollowUps } from "@/components/FollowUps";
import { updateAccount, addContact, addBrand, addBillingEntity, addActivity } from "@/app/actions/crm";
import { inviteClientContact } from "@/app/actions/clients";
import { PageHead, Badge, Money, fmtDateTime, OkNote } from "@/components/ui";
import { AccountFields } from "../AccountFields";

export default async function AccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; invite?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:view");
  const { id } = await params; const sp = await searchParams;
  const [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, id));
  if (!a) notFound();
  const [contacts, brands, billing, opps, children, all, acts, projects] = await Promise.all([
    db.select({ c: schema.contacts, u: schema.users }).from(schema.contacts).leftJoin(schema.users, eq(schema.users.id, schema.contacts.userId)).where(eq(schema.contacts.accountId, id)).orderBy(asc(schema.contacts.name)),
    db.select().from(schema.brands).where(eq(schema.brands.accountId, id)),
    db.select().from(schema.billingEntities).where(eq(schema.billingEntities.accountId, id)),
    db.select().from(schema.opportunities).where(eq(schema.opportunities.accountId, id)).orderBy(desc(schema.opportunities.createdAt)),
    db.select().from(schema.accounts).where(eq(schema.accounts.parentAccountId, id)),
    db.select().from(schema.accounts).orderBy(asc(schema.accounts.name)),
    db.select({ a: schema.activities, by: schema.users }).from(schema.activities).leftJoin(schema.users, eq(schema.users.id, schema.activities.authorId)).where(and(eq(schema.activities.entityType, "account"), eq(schema.activities.entityId, id))).orderBy(desc(schema.activities.occurredAt)),
    db.select().from(schema.projects).where(eq(schema.projects.accountId, id)),
  ]);
  const stages = await getStages();
  const parent = all.find((x) => x.id === a.parentAccountId);
  const editable = can(u, "accounts:edit");
  return (
    <>
      <PageHead kicker={`Account${parent ? " · part of " + parent.name : ""}`} title={a.name}>
        {can(u, "pipeline:edit") && <Link className="btn primary" href={`/app/pipeline/new?accountId=${id}`}>Log enquiry</Link>}
      </PageHead>
      <OkNote m={sp.ok} />
      {sp.invite && <div className="notice good" style={{ marginBottom: 16 }}>Client portal invitation created. Email sending is not connected yet, so send this link yourself: <code>{decodeURIComponent(sp.invite)}</code></div>}
      <div className="split">
        <div>
          <div className="card">
            <div className="card-head"><h2>Contacts</h2></div>
            <table className="t">
              <thead><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th><th>Role</th><th>Portal</th></tr></thead>
              <tbody>{contacts.map(({ c, u: cu }) => (
                <tr key={c.id}>
                  <td><Link className="link" href={`/app/contacts/${c.id}`}>{c.name}</Link></td><td className="muted">{c.title}</td><td className="muted">{c.email}</td><td className="muted">{c.phone}</td>
                  <td>{c.isDecisionMaker && <Badge s="violet">decision-maker</Badge>} {c.isProcurement && <Badge s="pink">procurement</Badge>}</td>
                  <td>{cu ? <Badge s="good">active</Badge> : editable && c.email ? (
                    <form action={inviteClientContact}><input type="hidden" name="contactId" value={c.id} /><button className="btn sm">Invite</button></form>
                  ) : <span className="faint">-</span>}</td>
                </tr>
              ))}</tbody>
            </table>
            {editable && (
              <form action={addContact} className="form-grid" style={{ marginTop: 14 }}>
                <input type="hidden" name="accountId" value={id} />
                <input name="name" placeholder="Name" required /><input name="title" placeholder="Title" />
                <input name="email" type="email" placeholder="Email" /><input name="phone" placeholder="Phone" />
                <label className="row"><input type="checkbox" name="isDecisionMaker" /> Decision-maker</label>
                <label className="row"><input type="checkbox" name="isProcurement" /> Procurement</label>
                <div><button className="btn sm">Add contact</button></div>
              </form>
            )}
          </div>
          <div className="card">
            <div className="card-head"><h2>Opportunities and projects</h2></div>
            <table className="t"><tbody>
              {opps.map((o) => <tr key={o.id}><td className="mono faint">{o.ref}</td><td><Link className="link" href={`/app/opportunities/${o.id}`}>{o.title}</Link></td><td><Badge s={o.stageKey}>{stages.find((s) => s.key === o.stageKey)?.name}</Badge></td><td className="right"><Money v={o.value} /></td></tr>)}
              {projects.map((p) => <tr key={p.id}><td className="mono faint">{p.ref}</td><td><Link className="link" href={`/app/projects/${p.id}`}>{p.name}</Link></td><td><Badge s={p.phase} /></td><td /></tr>)}
            </tbody></table>
          </div>
          <div className="card">
            <div className="card-head"><h2>Communication history</h2></div>
            <form action={addActivity} className="row" style={{ marginBottom: 12 }}>
              <input type="hidden" name="entityType" value="account" /><input type="hidden" name="entityId" value={id} /><input type="hidden" name="back" value={`/app/accounts/${id}`} />
              <select name="kind" style={{ width: 110 }}><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option></select>
              <input name="body" placeholder="Log a note" style={{ flex: 1 }} /><button className="btn">Add</button>
            </form>
            <ul className="list-plain">{acts.map(({ a: x, by }) => <li key={x.id} className="row between"><span><Badge s={x.kind} /> {x.body}</span><span className="faint" style={{ fontSize: 12 }}>{by?.name} · {fmtDateTime(x.occurredAt)}</span></li>)}</ul>
          </div>
        </div>
        <div>
          <form action={updateAccount} className="card">
            <input type="hidden" name="id" value={id} />
            <div className="card-head"><h3>Details</h3>{editable && <button className="btn sm">Save</button>}</div>
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}><AccountFields a={a} accounts={all} people={await getInternalUsers()} me={u.id} /></fieldset>
          </form>
          <FollowUps entityType="account" entityId={id} back={`/app/accounts/${id}`} people={await getInternalUsers()} meId={u.id} />
          {children.length > 0 && <div className="card"><h3>Subsidiaries</h3><ul className="list-plain">{children.map((c) => <li key={c.id}><Link className="link" href={`/app/accounts/${c.id}`}>{c.name}</Link></li>)}</ul></div>}
          <div className="card">
            <div className="card-head"><h3>Brands</h3></div>
            <ul className="list-plain">{brands.map((b) => <li key={b.id}>{b.name}</li>)}</ul>
            {editable && <form action={addBrand} className="row" style={{ marginTop: 10 }}><input type="hidden" name="accountId" value={id} /><input name="name" placeholder="Brand" required style={{ flex: 1 }} /><button className="btn sm">Add</button></form>}
          </div>
          <div className="card">
            <div className="card-head"><h3>Billing entities</h3></div>
            <ul className="list-plain">{billing.map((b) => <li key={b.id}><div>{b.legalName}</div><div className="faint" style={{ fontSize: 12 }}>TRN {b.trn ?? "-"} · {b.paymentTermsDays} days</div></li>)}</ul>
            {editable && <form action={addBillingEntity} className="stack" style={{ marginTop: 10 }}><input type="hidden" name="accountId" value={id} /><input name="legalName" placeholder="Legal name" required /><input name="trn" placeholder="Tax registration number" /><input name="paymentTermsDays" placeholder="Payment terms (days)" /><button className="btn sm">Add</button></form>}
          </div>
        </div>
      </div>
    </>
  );
}
