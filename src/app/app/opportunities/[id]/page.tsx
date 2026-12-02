import { asc, desc, eq, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getInternalUsers, getStages } from "@/lib/org";
import { updateOpportunity, setGoNoGo, addActivity, uploadFile } from "@/app/actions/crm";
import { Badge, fmtDateTime, ErrorNote, OkNote } from "@/components/ui";
import { FileList } from "@/components/FileList";
import { NamedButton } from "@/components/NamedButton";

export default async function OppOverview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  const stages = await getStages();
  const people = await getInternalUsers();
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, o.accountId)).orderBy(asc(schema.contacts.name));
  const acts = await db.select({ a: schema.activities, by: schema.users }).from(schema.activities)
    .leftJoin(schema.users, eq(schema.users.id, schema.activities.authorId))
    .where(and(eq(schema.activities.entityType, "opportunity"), eq(schema.activities.entityId, id)))
    .orderBy(desc(schema.activities.occurredAt));
  const editable = can(u, "pipeline:edit");
  const back = `/app/opportunities/${id}`;
  return (
    <div className="split">
      <div>
        <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
        <form action={updateOpportunity} className="card">
          <input type="hidden" name="id" value={id} />
          <div className="card-head"><h2>Deal</h2>{editable && <button className="btn primary sm">Save</button>}</div>
          <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="form-grid">
              <label className="f full"><span>Title</span><input name="title" defaultValue={o.title} /></label>
              <label className="f"><span>Stage</span><select name="stageKey" defaultValue={o.stageKey}>{stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
              <label className="f"><span>Owner</span><select name="ownerId" defaultValue={o.ownerId ?? ""}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="f"><span>Value (AED)</span><input name="value" defaultValue={o.value} inputMode="decimal" /></label>
              <label className="f"><span>Probability %</span><input name="probability" defaultValue={o.probability} type="number" min={0} max={100} /></label>
              <label className="f"><span>Source</span><select name="source" defaultValue={o.source}>{["inbound", "referral", "tender", "rfp", "outbound"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
              <label className="f"><span>Primary contact</span><select name="primaryContactId" defaultValue={o.primaryContactId ?? ""}><option value="">None</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="f"><span>Pitch deadline</span><input type="date" name="pitchDeadline" defaultValue={o.pitchDeadline ?? ""} /></label>
              <label className="f"><span>Event date</span><input type="date" name="eventDate" defaultValue={o.eventDate ?? ""} /></label>
              <label className="f"><span>Expected decision</span><input type="date" name="expectedCloseDate" defaultValue={o.expectedCloseDate ?? ""} /></label>
              <label className="f"><span>Win or loss reason</span><input name="winLossReason" defaultValue={o.winLossReason ?? ""} /></label>
              <label className="f"><span>Next action</span><input name="nextAction" defaultValue={o.nextAction ?? ""} /></label>
              <label className="f"><span>Next action due</span><input type="date" name="nextActionDue" defaultValue={o.nextActionDue ?? ""} /></label>
            </div>
          </fieldset>
        </form>
        <div className="card">
          <div className="card-head"><h2>Activity</h2></div>
          <form action={addActivity} className="row" style={{ marginBottom: 14, alignItems: "flex-start" }}>
            <input type="hidden" name="entityType" value="opportunity" /><input type="hidden" name="entityId" value={id} /><input type="hidden" name="back" value={back} />
            <select name="kind" style={{ width: 110 }}><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option></select>
            <input name="body" placeholder="Log a call, meeting or note" style={{ flex: 1 }} />
            <button className="btn">Add</button>
          </form>
          <ul className="list-plain">
            {acts.map(({ a, by }) => (
              <li key={a.id}><div className="row between"><span><Badge s={a.kind}>{a.kind}</Badge> {a.body}</span><span className="faint nowrap" style={{ fontSize: 12 }}>{by?.name ?? "System"} · {fmtDateTime(a.occurredAt)}</span></div></li>
            ))}
          </ul>
        </div>
      </div>
      <div>
        <div className="card">
          <div className="card-head"><h3>Go / no-go</h3><Badge s={o.goNoGo ?? "pending"}>{(o.goNoGo ?? "pending").replace("_", "-")}</Badge></div>
          {o.goNoGoNote && <p className="muted">{o.goNoGoNote}</p>}
          {editable && (
            <form action={setGoNoGo} className="stack">
              <input type="hidden" name="id" value={id} />
              <input name="note" placeholder="Reason (budget, fit, capacity, timing)" />
              <div className="row"><NamedButton name="decision" value="go" className="btn sm">Go</NamedButton><NamedButton name="decision" value="no_go" className="btn danger sm">No-go</NamedButton></div>
            </form>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h3>Files and moodboards</h3></div>
          <FileList ownerType="opportunity" ownerId={id} />
          <form action={uploadFile} className="stack" style={{ marginTop: 12 }}>
            <input type="hidden" name="ownerType" value="opportunity" /><input type="hidden" name="ownerId" value={id} /><input type="hidden" name="back" value={back} />
            <input type="file" name="file" required />
            <button className="btn sm">Upload</button>
          </form>
        </div>
      </div>
    </div>
  );
}
