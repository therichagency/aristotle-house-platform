import { notFound } from "next/navigation";
import Link from "next/link";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { clientRecipientFor } from "@/lib/permissions";
import { approveProposal, requestRevision, commentOnProposal } from "@/app/actions/proposals";
import { ProposalDocument } from "@/components/ProposalDocument";
import { formatMoney } from "@/lib/money";
import { fmtDateTime, ErrorNote, OkNote } from "@/components/ui";
import type { ClientProposalSnapshot } from "@/lib/proposal-types";
import "@/app/proposal.css";

export const metadata = { title: "Proposal" };

export default async function ClientProposal({ params, searchParams }: { params: Promise<{ versionId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const u = await requireUser();
  const { versionId } = await params; const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(versionId)) notFound();
  const rec = await clientRecipientFor(u, versionId);
  if (!rec) notFound(); // not shared with this person: indistinguishable from a missing proposal
  if (!rec.r.firstViewedAt) await db.update(schema.proposalRecipients).set({ firstViewedAt: new Date() }).where(and(eq(schema.proposalRecipients.id, rec.r.id), isNull(schema.proposalRecipients.firstViewedAt)));
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  const snap = v.snapshot as ClientProposalSnapshot;
  const [approval] = await db.select().from(schema.proposalApprovals).where(eq(schema.proposalApprovals.versionId, versionId));
  const comments = await db.select({ c: schema.proposalComments, u: schema.users }).from(schema.proposalComments).innerJoin(schema.users, eq(schema.users.id, schema.proposalComments.userId)).where(eq(schema.proposalComments.versionId, versionId)).orderBy(asc(schema.proposalComments.createdAt));
  // newer version shared with this same person?
  const newer = await db.select({ v: schema.proposalVersions }).from(schema.proposalVersions).innerJoin(schema.proposalRecipients, eq(schema.proposalRecipients.versionId, schema.proposalVersions.id))
    .where(and(eq(schema.proposalVersions.proposalId, v.proposalId), eq(schema.proposalRecipients.contactId, rec.c.id))).orderBy(desc(schema.proposalVersions.number)).limit(1);
  const latest = newer[0]?.v;
  const m = (x: string) => formatMoney(x, snap.pricing.currency, 0);
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}>
        <div><div className="readout">{snap.ref} · version {v.number}</div><h1 style={{ fontSize: 28, marginTop: 6 }}>{snap.title}</h1></div>
        <div className="row"><a className="btn" href={`/api/proposals/${v.id}/pdf`}>Download PDF</a></div>
      </div>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      {latest && latest.id !== v.id && <div className="notice warn" style={{ marginBottom: 16 }}>There's a newer version of this proposal. <Link className="link" href={`/client/proposals/${latest.id}`}>Open version {latest.number}</Link></div>}
      <div className="card row between" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 24 }}>
          {snap.pricing.options.map((o) => <div key={o.key}><div className="readout">Option {o.key}{o.recommended && snap.pricing.options.length > 1 ? " · recommended" : ""}</div><b>{o.name}</b> <span className="num">{m(o.total)}</span> <span className="faint" style={{ fontSize: 12 }}>incl. {snap.pricing.taxName}</span></div>)}
        </div>
        <a className={`btn ${approval || v.status !== "issued" ? "" : "primary"}`} href="#decide">{approval ? "View approval" : v.status === "issued" ? (rec.r.canApprove ? "Review and approve" : "Comment") : "Status"}</a>
      </div>
      <div style={{ border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden", marginBottom: 20 }}>
        <ProposalDocument snap={snap} />
      </div>
      <div className="grid g2" id="decide">
        <div className="card">
          {approval ? (
            <>
              <h2 style={{ marginBottom: 8 }}>Approved</h2>
              <p>Option {approval.optionKey} ({snap.pricing.options.find((o) => o.key === approval.optionKey)?.name}) was approved by {approval.approverName} on {fmtDateTime(approval.approvedAt)}.</p>
              <p className="muted">Total {m(snap.pricing.options.find((o) => o.key === approval.optionKey)?.total ?? "0")} including {snap.pricing.taxName}. The team will be in touch about the contract and deposit.</p>
            </>
          ) : v.status !== "issued" ? (
            <><h2 style={{ marginBottom: 8 }}>{v.status === "superseded" ? "Replaced" : "Revision requested"}</h2><p className="muted">{v.status === "superseded" ? "This version has been replaced and can no longer be approved." : "We're working on your changes and will issue a new version."}</p></>
          ) : rec.r.canApprove ? (
            <form action={approveProposal} className="stack">
              <input type="hidden" name="versionId" value={v.id} />
              <h2>Approve this proposal</h2>
              {snap.pricing.options.map((o, i) => (
                <label key={o.key} className="card" style={{ display: "flex", gap: 12, alignItems: "flex-start", cursor: "pointer", padding: 14, margin: 0, borderColor: o.recommended ? "var(--signal)" : undefined }}>
                  <input type="radio" name="optionKey" value={o.key} defaultChecked={snap.pricing.options.length === 1 || o.recommended || (i === 0 && !snap.pricing.options.some((x) => x.recommended))} required style={{ width: "auto", marginTop: 4 }} />
                  <span style={{ flex: 1 }}><b>Option {o.key}: {o.name}</b>{o.recommended && snap.pricing.options.length > 1 && <span className="badge pink" style={{ marginLeft: 8 }}>recommended</span>}<br /><span className="muted" style={{ fontSize: 13 }}>{o.summary}</span></span>
                  <span className="num" style={{ fontWeight: 600 }}>{m(o.total)}<br /><span className="faint" style={{ fontSize: 11, fontWeight: 400 }}>incl. {snap.pricing.taxName}</span></span>
                </label>
              ))}
              <textarea name="comment" placeholder="Anything to add (optional)" style={{ minHeight: 60 }} />
              <label className="row" style={{ alignItems: "flex-start" }}><input type="checkbox" name="confirm" style={{ marginTop: 3 }} /><span style={{ fontSize: 13 }}>I approve the selected option of version {v.number} on behalf of {snap.client.name}, including the payment terms and assumptions in the proposal. I understand the contract follows separately.</span></label>
              <button className="btn primary" style={{ height: 42 }}>Approve version {v.number}</button>
            </form>
          ) : <p className="muted">You can review and comment on this proposal. Approval rests with another named approver at {snap.client.name}.</p>}
        </div>
        <div className="card stack">
          {v.status === "issued" && (
            <form action={requestRevision} className="stack">
              <input type="hidden" name="versionId" value={v.id} />
              <h3>Request changes</h3>
              <textarea name="body" placeholder="What would you like changed?" />
              <div><button className="btn">Send revision request</button></div>
            </form>
          )}
          <h3>Comments</h3>
          <ul className="list-plain">{comments.map(({ c, u: cu }) => <li key={c.id} style={{ fontSize: 13 }}>{c.body}<div className="faint" style={{ fontSize: 11 }}>{cu.name} · {fmtDateTime(c.createdAt)}</div></li>)}</ul>
          <form action={commentOnProposal} className="row"><input type="hidden" name="versionId" value={v.id} /><input name="body" placeholder="Add a comment" style={{ flex: 1 }} /><button className="btn">Post</button></form>
        </div>
      </div>
    </>
  );
}
