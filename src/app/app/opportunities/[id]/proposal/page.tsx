import Link from "next/link";
import crypto from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { loadEstimate, approvalState } from "@/lib/estimates";
import { LAYOUTS, LIBRARY_IMAGES, imageUrl } from "@/lib/proposal-types";
import { createProposal, updateProposal, addSection, updateSection, moveSection, deleteSection, issueProposal } from "@/app/actions/proposals";
import { Badge, Money, fmtDateTime, fmtDate, OkNote, ErrorNote } from "@/components/ui";
import { ConvertButton } from "./ConvertButton";
import { NamedButton } from "@/components/NamedButton";

export const metadata = { title: "Proposal studio" };

export default async function Studio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; edit?: string; issued?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.opportunityId, id));
  const editable = can(u, "proposal:edit");
  if (!p) {
    const templates = await db.select().from(schema.proposalTemplates);
    return (
      <div>
        <h2 style={{ marginBottom: 6 }}>Start a proposal</h2>
        <p className="muted" style={{ marginBottom: 18 }}>Pick a template. It pulls in the brief, the lead creative route and the costed options, so you start from a full draft rather than a blank page.</p>
        <div className="grid g3">
          {templates.map((t) => (
            <form key={t.id} action={createProposal} className="card" style={{ padding: 0, overflow: "hidden" }}>
              <input type="hidden" name="opportunityId" value={id} /><input type="hidden" name="templateId" value={t.id} />
              <div style={{ height: 150, background: `${t.theme === "bone" ? "#F2EFE8" : "#0B0A0F"} url(/brand/imagery/${t.theme === "bone" ? "heat-hands-bone" : "heat-bust-profile"}.jpg) right/contain no-repeat`, borderBottom: "1px solid var(--line)" }} />
              <div style={{ padding: 16 }}>
                <h3>{t.name}</h3>
                <p className="muted" style={{ fontSize: 13, margin: "6px 0 12px" }}>{t.description}</p>
                <div className="faint" style={{ fontSize: 12, marginBottom: 12 }}>{t.defaultSections.length} pages · {t.theme === "bone" ? "Bone" : "Ink"} theme</div>
                {editable && <button className="btn primary sm">Use this template</button>}
              </div>
            </form>
          ))}
        </div>
      </div>
    );
  }
  const sections = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.proposalId, p.id)).orderBy(asc(schema.proposalSections.sort));
  const versions = await db.select({ v: schema.proposalVersions, by: schema.users }).from(schema.proposalVersions).leftJoin(schema.users, eq(schema.users.id, schema.proposalVersions.issuedBy)).where(eq(schema.proposalVersions.proposalId, p.id)).orderBy(desc(schema.proposalVersions.number));
  const vids = versions.map((x) => x.v.id);
  const recipients = vids.length ? await db.select({ r: schema.proposalRecipients, c: schema.contacts }).from(schema.proposalRecipients).innerJoin(schema.contacts, eq(schema.contacts.id, schema.proposalRecipients.contactId)).where(inArray(schema.proposalRecipients.versionId, vids)) : [];
  const approvals = vids.length ? await db.select().from(schema.proposalApprovals).where(inArray(schema.proposalApprovals.versionId, vids)) : [];
  const comments = vids.length ? await db.select({ c: schema.proposalComments, u: schema.users }).from(schema.proposalComments).innerJoin(schema.users, eq(schema.users.id, schema.proposalComments.userId)).where(inArray(schema.proposalComments.versionId, vids)).orderBy(desc(schema.proposalComments.createdAt)) : [];
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, o.accountId)).orderBy(asc(schema.contacts.name));
  const { options } = await loadEstimate(id);
  const states = await Promise.all(options.map((x) => approvalState(x)));
  const uploads = await db.select().from(schema.files).where(and(eq(schema.files.ownerType, "proposal"), eq(schema.files.ownerId, p.id)));
  const approvedVersion = versions.find((x) => x.v.status === "approved");
  const [project] = approvedVersion ? await db.select().from(schema.projects).where(eq(schema.projects.sourceProposalVersionId, approvedVersion.v.id)) : [];
  const idem = crypto.randomUUID();
  const pics = [...LIBRARY_IMAGES.map((n) => `lib:${n}`), ...uploads.map((f) => f.id)];

  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      {approvedVersion && (
        <div className="notice good" style={{ marginBottom: 16 }}>
          <div className="row between">
            <span>Approved: version {approvedVersion.v.number}, option {approvals.find((a) => a.versionId === approvedVersion.v.id)?.optionKey}, by {approvals.find((a) => a.versionId === approvedVersion.v.id)?.approverName} on {fmtDateTime(approvals.find((a) => a.versionId === approvedVersion.v.id)?.approvedAt)}.</span>
            {project ? <Link className="btn bone sm" href={`/app/projects/${project.id}`}>Open project {project.ref}</Link> : can(u, "project:create") && <ConvertButton versionId={approvedVersion.v.id} />}
          </div>
        </div>
      )}
      <div className="split">
        <div>
          <form action={updateProposal} className="card">
            <input type="hidden" name="proposalId" value={p.id} />
            <div className="card-head"><div><div className="readout">{p.ref}</div><h2>Proposal settings</h2></div>
              <div className="row"><Link className="btn" href={`/app/opportunities/${id}/proposal/preview`} target="_blank">Preview draft</Link>{editable && <button className="btn primary sm">Save</button>}</div></div>
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="form-grid">
                <label className="f full"><span>Title</span><input name="title" defaultValue={p.title} /></label>
                <label className="f full"><span>Subtitle</span><input name="subtitle" defaultValue={p.subtitle ?? ""} /></label>
                <label className="f"><span>Theme</span><select name="theme" defaultValue={p.theme}><option value="ink">Ink (dark)</option><option value="bone">Bone (light)</option></select></label>
                <label className="f"><span>Investment shown as</span><select name="pricingDisplay" defaultValue={p.pricingDisplay}><option value="single">A single figure</option><option value="grouped">Grouped subtotals</option><option value="itemised">Itemised breakdown</option></select></label>
                <label className="f"><span>Valid until</span><input type="date" name="validUntil" defaultValue={p.validUntil ?? ""} /></label>
                <label className="f"><span>Cover image</span><select name="hero" defaultValue={p.heroImageFileId ?? "lib:heat-bust-profile"}>{pics.map((x) => <option key={x} value={x}>{x.startsWith("lib:") ? x.slice(4) : uploads.find((f) => f.id === x)?.name}</option>)}</select></label>
                <label className="f full"><span>Payment terms</span><textarea name="paymentTerms" defaultValue={p.paymentTerms ?? ""} /></label>
                <label className="f full"><span>Assumptions</span><textarea name="assumptions" defaultValue={p.assumptions ?? ""} /></label>
              </div>
            </fieldset>
          </form>

          <div className="card">
            <div className="card-head"><h2>Pages</h2>
              {editable && <form action={addSection} className="row"><input type="hidden" name="proposalId" value={p.id} /><select name="layout" style={{ width: 200 }}>{Object.entries(LAYOUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="btn sm">Add page</button></form>}
            </div>
            {sections.map((s, i) => (
              <div key={s.id} id={`s-${s.id}`} style={{ borderTop: "1px solid var(--line)", padding: "12px 0" }}>
                <div className="row between">
                  <div className="row">
                    <span className="mono faint">{String(i + 1).padStart(2, "0")}</span>
                    <Badge s="violet">{LAYOUTS[s.layout as keyof typeof LAYOUTS] ?? s.layout}</Badge>
                    <b>{s.heading || <span className="faint">{s.layout === "cover" ? "Uses the proposal title" : "Untitled"}</span>}</b>
                    {s.isHidden && <Badge s="warn">hidden</Badge>}
                    {s.imageFileIds.length > 0 && <span className="faint" style={{ fontSize: 12 }}>{s.imageFileIds.length} image{s.imageFileIds.length > 1 ? "s" : ""}</span>}
                  </div>
                  {editable && (
                    <div className="row" style={{ gap: 4 }}>
                      <form action={moveSection}><input type="hidden" name="sectionId" value={s.id} /><NamedButton name="dir" value="up" className="btn ghost sm" disabled={i === 0} aria-label="Move up">↑</NamedButton></form>
                      <form action={moveSection}><input type="hidden" name="sectionId" value={s.id} /><NamedButton name="dir" value="down" className="btn ghost sm" disabled={i === sections.length - 1} aria-label="Move down">↓</NamedButton></form>
                      <Link className="btn sm" href={sp.edit === s.id ? `?#s-${s.id}` : `?edit=${s.id}#s-${s.id}`}>{sp.edit === s.id ? "Close" : "Edit"}</Link>
                    </div>
                  )}
                </div>
                {sp.edit === s.id && editable && (
                  <form action={updateSection} className="stack" style={{ marginTop: 12 }} encType="multipart/form-data">
                    <input type="hidden" name="sectionId" value={s.id} />
                    <div className="form-grid">
                      <label className="f"><span>Heading</span><input name="heading" defaultValue={s.heading} /></label>
                      <label className="f"><span>Kicker (small label)</span><input name="kicker" defaultValue={s.kicker ?? ""} /></label>
                      <label className="f full"><span>Text. Blank line for a new paragraph, "- " for bullets.</span><textarea name="body" defaultValue={s.body ?? ""} style={{ minHeight: 110 }} /></label>
                      <label className="f full"><span>Items, one per line: Title | text | date (YYYY-MM-DD, timeline only)</span><textarea name="items" defaultValue={(s.items ?? []).map((it) => [it.title, it.text, it.date].filter((x) => x !== undefined).join(" | ")).join("\n")} style={{ minHeight: 90 }} /></label>
                    </div>
                    <div>
                      <span className="readout">Images (in order of selection on the page)</span>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8, marginTop: 8 }}>
                        {pics.map((x) => (
                          <label key={x} style={{ position: "relative", cursor: "pointer" }}>
                            <input type="checkbox" name="images" value={x} defaultChecked={s.imageFileIds.includes(x)} style={{ position: "absolute", top: 6, left: 6, zIndex: 1 }} />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={imageUrl(x)!} alt="" style={{ width: "100%", height: 70, objectFit: "cover", borderRadius: 4, border: "1px solid var(--line)" }} />
                          </label>
                        ))}
                      </div>
                      <label className="f" style={{ marginTop: 10 }}><span>Upload an image (renders, venue plans, moodboard)</span><input type="file" name="upload" accept="image/*" /></label>
                    </div>
                    <div className="row between">
                      <label className="row"><input type="checkbox" name="isHidden" defaultChecked={s.isHidden} /> Hide from client</label>
                      <div className="row"><button className="btn primary sm">Save page</button></div>
                    </div>
                  </form>
                )}
                {sp.edit === s.id && editable && <form action={deleteSection} style={{ marginTop: 8 }}><input type="hidden" name="sectionId" value={s.id} /><button className="btn danger sm">Delete page</button></form>}
              </div>
            ))}
          </div>
        </div>

        <div>
          <form action={issueProposal} className="card stack">
            <input type="hidden" name="proposalId" value={p.id} /><input type="hidden" name="idempotencyKey" value={idem} />
            <h3>Issue to client</h3>
            <div>
              <div className="readout" style={{ marginBottom: 6 }}>Options to include</div>
              {options.map((x, i) => (
                <label key={x.id} className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
                  <span className="row" style={{ gap: 8 }}><input type="checkbox" name="optionKeys" value={x.key} defaultChecked={x.lines.length > 0} disabled={!x.lines.length} />{x.key} · {x.name}</span>
                  <span className="row" style={{ gap: 6 }}><Money v={x.totals.sell} />{states[i].needed && !states[i].approved && <Badge s="bad">needs approval</Badge>}</span>
                </label>
              ))}
              {!options.some((x) => x.lines.length) && <div className="notice warn">Cost at least one option before issuing. <Link className="link" href={`/app/opportunities/${id}/costing`}>Open costing</Link></div>}
            </div>
            <div>
              <div className="readout" style={{ marginBottom: 6 }}>Recipients and approvers</div>
              {contacts.filter((c) => c.email).map((c) => (
                <div key={c.id} className="row between" style={{ padding: "4px 0" }}>
                  <label className="row" style={{ gap: 8 }}><input type="checkbox" name="recipientIds" value={c.id} defaultChecked={c.isDecisionMaker} />{c.name}{!c.userId && <span className="faint" style={{ fontSize: 11 }}>(no portal login yet)</span>}</label>
                  <label className="row faint" style={{ gap: 6, fontSize: 12 }}><input type="checkbox" name="approverIds" value={c.id} defaultChecked={c.isDecisionMaker} />can approve</label>
                </div>
              ))}
              <p className="hint">Only these named contacts can open this version. Invite contacts to the portal from the account page.</p>
            </div>
            {can(u, "proposal:issue") && <button className="btn primary" disabled={!options.some((x) => x.lines.length)}>Issue version {(versions[0]?.v.number ?? 0) + 1}</button>}
            <p className="hint">Issuing freezes the content and prices into a snapshot. Later edits to pages or costing never change an issued version.</p>
          </form>

          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Versions</h3>
            {!versions.length && <p className="faint">Nothing issued yet.</p>}
            <ul className="list-plain">
              {versions.map(({ v, by }) => {
                const ap = approvals.find((a) => a.versionId === v.id);
                const rs = recipients.filter((r) => r.r.versionId === v.id);
                return (
                  <li key={v.id} style={sp.issued === v.id ? { background: "rgba(75,46,245,.08)", margin: "0 -8px", padding: "10px 8px", borderRadius: 6 } : undefined}>
                    <div className="row between"><b>Version {v.number}</b><Badge s={v.status} /></div>
                    <div className="faint" style={{ fontSize: 12 }}>Issued {fmtDateTime(v.issuedAt)} by {by?.name} · costing rev {v.estimateRevision}</div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>To: {rs.map((r) => `${r.c.name}${r.r.canApprove ? " (approver)" : ""}${r.r.firstViewedAt ? " · viewed" : ""}`).join(", ")}</div>
                    {ap && <div style={{ fontSize: 12, marginTop: 4, color: "var(--good)" }}>Approved option {ap.optionKey} by {ap.approverName}, {fmtDateTime(ap.approvedAt)}</div>}
                    {v.revisionNote && <div className="notice warn" style={{ fontSize: 12, marginTop: 6 }}>Revision requested: {v.revisionNote}</div>}
                    <div className="row" style={{ marginTop: 8 }}>
                      <a className="btn sm" href={`/p/${v.id}`} target="_blank">Web proposal</a>
                      <a className="btn sm" href={`/api/proposals/${v.id}/pdf`}>PDF</a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          {comments.length > 0 && (
            <div className="card"><h3 style={{ marginBottom: 10 }}>Client comments</h3>
              <ul className="list-plain">{comments.map(({ c, u: cu }) => <li key={c.id} style={{ fontSize: 13 }}>{c.kind === "revision_request" && <Badge s="warn">revision</Badge>} {c.body}<div className="faint" style={{ fontSize: 11 }}>{cu.name} · v{versions.find((x) => x.v.id === c.versionId)?.v.number} · {fmtDate(c.createdAt)}</div></li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
