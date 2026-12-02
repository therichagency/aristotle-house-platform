import Link from "next/link";
import { asc, desc, eq, and, count } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getInternalUsers, getStages } from "@/lib/org";
import { updateOpportunity, setGoNoGo, addActivity, uploadFile, moveStage, patchOpportunity, closeDeal, reopenDeal } from "@/app/actions/crm";
import { Badge, fmtDate, fmtDateTime, ErrorNote, OkNote, Initials } from "@/components/ui";
import { FileList } from "@/components/FileList";
import { NamedButton } from "@/components/NamedButton";
import { FollowUps } from "@/components/FollowUps";
import { D, formatMoney } from "@/lib/money";

const LOSS_REASONS = ["Price", "Budget cut or on hold", "Went with incumbent agency", "Creative didn't land", "Timing", "No decision", "Didn't qualify"];
const KIND_ICON: Record<string, string> = { call: "☏", email: "✉", meeting: "◎", note: "✎", system: "•" };

export default async function OppOverview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, o.accountId));
  const stages = await getStages();
  const people = await getInternalUsers();
  const owner = people.find((p) => p.id === o.ownerId);
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, o.accountId)).orderBy(asc(schema.contacts.name));
  const primary = contacts.find((c) => c.id === o.primaryContactId);
  const acts = await db.select({ a: schema.activities, by: schema.users }).from(schema.activities)
    .leftJoin(schema.users, eq(schema.users.id, schema.activities.authorId))
    .where(and(eq(schema.activities.entityType, "opportunity"), eq(schema.activities.entityId, id)))
    .orderBy(desc(schema.activities.occurredAt));
  const [{ n: rfqCount }] = await db.select({ n: count() }).from(schema.quoteRequests).where(eq(schema.quoteRequests.opportunityId, id));
  const editable = can(u, "pipeline:edit");
  const back = `/app/opportunities/${id}`;
  const t0 = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const stage = stages.find((s) => s.key === o.stageKey);
  const closed = !!(stage?.isWon || stage?.isLost);
  const flow = stages.filter((s) => !s.isLost && !s.isWon);
  const idx = flow.findIndex((s) => s.key === o.stageKey);
  const daysTo = (d: string | null) => (d ? Math.round((new Date(d + "T00:00:00").getTime() - new Date(t0 + "T00:00:00").getTime()) / 864e5) : null);
  const pitchIn = daysTo(o.pitchDeadline); const eventIn = daysTo(o.eventDate);
  const idle = Math.floor((Date.now() - new Date(o.lastActivityAt).getTime()) / 864e5);

  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      {closed ? (
        <div className={`deal-banner ${stage?.isWon ? "won" : "lost"}`}>
          <div><b>{stage?.isWon ? "Won" : "Lost"}</b>{o.closedAt && <span className="muted"> · {fmtDate(o.closedAt)}</span>}{o.winLossReason && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{o.winLossReason}</div>}</div>
          {editable && <form action={reopenDeal}><input type="hidden" name="id" value={id} /><button className="btn sm">Reopen</button></form>}
        </div>
      ) : (
        <div className="stage-track">
          {flow.map((s, i) => (
            <form key={s.key} action={moveStage} className={`st ${i < idx ? "past" : i === idx ? "now" : ""}`}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="stageKey" value={s.key} />
              <button disabled={!editable || i === idx} title={`Move to ${s.name}`}><span className="st-dot" />{s.name}</button>
            </form>
          ))}
          {editable && (
            <div className="st-close">
              <form action={closeDeal}><input type="hidden" name="id" value={id} /><input type="hidden" name="outcome" value="won" /><button className="btn sm won-btn">Mark won</button></form>
              <details className="menu">
                <summary className="btn sm danger">Mark lost</summary>
                <form action={closeDeal} className="pop" style={{ width: 300, padding: 12 }}>
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="outcome" value="lost" />
                  <div className="readout" style={{ marginBottom: 8 }}>Why did we lose it?</div>
                  <div className="chips" style={{ marginBottom: 10 }}>{LOSS_REASONS.map((r) => <label key={r} className="chip check" style={{ height: 28, fontSize: 12 }}><input type="radio" name="reason" value={r} />{r}</label>)}</div>
                  <input name="reason" placeholder="Or write it" style={{ marginBottom: 10 }} />
                  <button className="btn danger" style={{ width: "100%" }}>Mark lost</button>
                </form>
              </details>
            </div>
          )}
        </div>
      )}

      <div className="deal-stats">
        <div><span className="readout">Value</span><b>{formatMoney(o.value)}</b></div>
        <div><span className="readout">Weighted</span><b>{formatMoney(D(o.value).mul(o.probability).div(100))}</b><i className="mini-bar"><i style={{ width: `${o.probability}%` }} /></i></div>
        <div><span className="readout">Pitch</span><b>{o.pitchDeadline ? fmtDate(o.pitchDeadline, false) : "-"}</b>{pitchIn !== null && !closed && <small style={{ color: pitchIn < 0 ? "var(--text-3)" : pitchIn <= 7 ? "var(--warn)" : undefined }}>{pitchIn < 0 ? "passed" : pitchIn === 0 ? "today" : `in ${pitchIn} days`}</small>}</div>
        <div><span className="readout">Event</span><b>{o.eventDate ? fmtDate(o.eventDate, false) : "-"}</b>{eventIn !== null && eventIn >= 0 && <small>in {eventIn} days</small>}</div>
        <div><span className="readout">Owner</span><b className="row" style={{ gap: 8, fontSize: 14 }}><Initials name={owner?.name} />{owner?.name ?? "Unassigned"}</b></div>
        <div><span className="readout">Last touch</span><b>{idle === 0 ? "Today" : `${idle}d ago`}</b>{idle >= 14 && !closed && <small style={{ color: "var(--warn)" }}>stalled</small>}</div>
      </div>

      <div className="split">
        <div>
          {!closed && (
            <div className="card next-step">
              <div className="readout" style={{ marginBottom: 8 }}>Next step</div>
              {o.nextAction ? (
                <div className="row between"><div style={{ fontSize: 16, fontWeight: 600 }}>{o.nextAction}</div>{o.nextActionDue && <Badge s={o.nextActionDue < t0 ? "urgent" : o.nextActionDue === t0 ? "high" : "low"}>{o.nextActionDue < t0 ? "overdue " : "due "}{fmtDate(o.nextActionDue, false)}</Badge>}</div>
              ) : <div style={{ color: "var(--warn)" }}>No next step set. Add a follow-up below so this deal keeps moving.</div>}
            </div>
          )}
          <FollowUps entityType="opportunity" entityId={id} back={back} people={people} meId={u.id} editable={editable} />

          <div className="card">
            <div className="card-head"><h3>Timeline</h3><span className="faint" style={{ fontSize: 12 }}>{acts.length} entries</span></div>
            <form action={addActivity} className="composer">
              <input type="hidden" name="entityType" value="opportunity" /><input type="hidden" name="entityId" value={id} /><input type="hidden" name="back" value={back} />
              <div className="chips">{["note", "call", "email", "meeting"].map((k, i) => <label key={k} className="chip check" style={{ height: 28, fontSize: 12 }}><input type="radio" name="kind" value={k} defaultChecked={i === 0} />{KIND_ICON[k]} {k[0].toUpperCase() + k.slice(1)}</label>)}</div>
              <div className="row"><input name="body" placeholder="What happened? Log a call, an email, a meeting or a note" style={{ flex: 1 }} /><button className="btn">Log</button></div>
            </form>
            <ol className="timeline">
              {acts.map(({ a, by }) => (
                <li key={a.id} className={`k-${a.kind}`}>
                  <span className="tl-ic">{KIND_ICON[a.kind] ?? "•"}</span>
                  <div><div>{a.body}</div><div className="faint" style={{ fontSize: 11.5, marginTop: 2 }}>{by?.name ?? "System"} · {fmtDateTime(a.occurredAt)}</div></div>
                </li>
              ))}
            </ol>
          </div>

          <details className="card details-card">
            <summary><h3>All deal details</h3><span className="faint" style={{ fontSize: 12 }}>Edit</span></summary>
            <form action={updateOpportunity} style={{ marginTop: 16 }}>
              <input type="hidden" name="id" value={id} />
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
                {editable && <div className="save-bar"><span /><button className="btn primary">Save details</button></div>}
              </fieldset>
            </form>
          </details>
        </div>

        <div>
          <div className="card">
            <div className="card-head"><h3>Client</h3><Link className="btn ghost sm" href={`/app/accounts/${acc.id}`}>Account</Link></div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{acc.name}</div>
            <div className="faint" style={{ fontSize: 12.5 }}>{[acc.industry, acc.city].filter(Boolean).join(" · ")}</div>
            {primary ? (
              <div className="person">
                <Initials name={primary.name} />
                <div style={{ minWidth: 0 }}>
                  <Link href={`/app/contacts/${primary.id}`} className="link" style={{ fontWeight: 600 }}>{primary.name}</Link>
                  <div className="faint" style={{ fontSize: 12 }}>{primary.title}{primary.isDecisionMaker ? " · decision maker" : ""}</div>
                  <div className="row" style={{ gap: 6, marginTop: 6 }}>{primary.email && <a className="btn sm" href={`mailto:${primary.email}`}>Email</a>}{primary.phone && <a className="btn sm" href={`tel:${primary.phone.replace(/\s/g, "")}`}>Call</a>}{primary.phone && <a className="btn sm" href={`https://wa.me/${primary.phone.replace(/\D/g, "")}`} target="_blank">WhatsApp</a>}</div>
                </div>
              </div>
            ) : editable && contacts.length > 0 ? (
              <form action={patchOpportunity} className="row" style={{ marginTop: 12 }}><input type="hidden" name="id" value={id} /><select name="primaryContactId" style={{ flex: 1 }}>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="btn sm">Set contact</button></form>
            ) : <p className="faint" style={{ fontSize: 13, marginTop: 10 }}>No contact on this account yet.</p>}
          </div>
          {!closed && editable && (
            <div className="card">
              <h3 style={{ marginBottom: 12 }}>Quick update</h3>
              <form action={patchOpportunity} className="stack">
                <input type="hidden" name="id" value={id} />
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <label className="f" style={{ flex: 2 }}><span>Value</span><input name="value" defaultValue={Number(o.value).toFixed(0)} inputMode="decimal" /></label>
                  <label className="f" style={{ flex: 1 }}><span>Chance %</span><input name="probability" defaultValue={o.probability} inputMode="numeric" /></label>
                </div>
                <label className="f"><span>Owner</span><select name="ownerId" defaultValue={o.ownerId ?? ""}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                <button className="btn sm">Update</button>
              </form>
            </div>
          )}
          <div className="card">
            <div className="card-head"><h3>Go / no-go</h3><Badge s={o.goNoGo ?? "pending"}>{(o.goNoGo ?? "pending").replace("_", "-")}</Badge></div>
            {o.goNoGoNote && <p className="muted">{o.goNoGoNote}</p>}
            {editable && !closed && (
              <form action={setGoNoGo} className="stack">
                <input type="hidden" name="id" value={id} />
                <input name="note" placeholder="Reason (budget, fit, capacity, timing)" />
                <div className="row"><NamedButton name="decision" value="go" className="btn sm">Go</NamedButton><NamedButton name="decision" value="no_go" className="btn danger sm">No-go</NamedButton></div>
              </form>
            )}
          </div>
          {can(u, "costing:view") && (
            <Link href={`/app/opportunities/${id}/costing#quotes`} className="card link-card">
              <div><h3>Supplier quotes</h3><div className="faint" style={{ fontSize: 12.5, marginTop: 4 }}>{rfqCount ? `${rfqCount} request${rfqCount > 1 ? "s" : ""} sent` : "Ask suppliers to price this job"}</div></div><span>→</span>
            </Link>
          )}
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
    </>
  );
}
