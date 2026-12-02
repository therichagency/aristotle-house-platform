import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadAssetForViewer } from "@/lib/creative";
import { decideCreative } from "@/app/actions/creative";
import { ReviewCanvas } from "@/components/ReviewCanvas";
import { NamedButton } from "@/components/NamedButton";
import { fmtDateTime, ErrorNote, OkNote } from "@/components/ui";

export const metadata = { title: "Review" };

export default async function ClientAsset({ params, searchParams }: { params: Promise<{ assetId: string }>; searchParams: Promise<{ v?: string; ok?: string; error?: string }> }) {
  const u = await requireUser();
  const { assetId } = await params; const sp = await searchParams;
  const data = await loadAssetForViewer(u, assetId, sp.v);
  if (!data || !data.current) notFound();
  const { a, versions, current, comments, decisions } = data;
  const latest = versions[0];
  const isLatest = current.v.id === latest.v.id;
  const open = current.v.status === "in_review" && isLatest;
  const decided = decisions.find((d) => d.d.versionId === current.v.id);
  return (
    <>
      <Link className="btn ghost sm" href="/client/creative">← All designs and videos</Link>
      <div className="row between" style={{ margin: "10px 0 12px" }}>
        <div><div className="readout">{a.category} · version {current.v.number}</div><h1 style={{ fontSize: 28, marginTop: 6 }}>{a.title}</h1></div>
        <a className="btn sm" href={`/api/files/${current.f.id}`} target="_blank">Download</a>
      </div>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      {!isLatest && <div className="notice warn" style={{ marginBottom: 12 }}>You're looking at an earlier version. <Link className="link" href={`?v=${latest.v.id}`}>Open version {latest.v.number}</Link></div>}
      {current.v.note && <div className="notice" style={{ marginBottom: 12 }}><b>From the team:</b> {current.v.note}</div>}
      {versions.length > 1 && <div className="version-strip" style={{ marginBottom: 12 }}>{versions.map((x) => <Link key={x.v.id} href={`?v=${x.v.id}`} className={x.v.id === current.v.id ? "on" : ""}><b>v{x.v.number}</b> <span className="faint">· {fmtDateTime(x.v.sharedAt)}</span></Link>)}</div>}
      <ReviewCanvas versionId={current.v.id} kind={a.kind as "design"} src={`/api/files/${current.f.id}`} comments={comments} canComment={open} canResolve={false} canInternal={false}
        lockedReason={open ? undefined : decided ? `${decided.d.decision === "approved" ? "Approved" : "Changes requested"} by ${decided.u.name} on ${fmtDateTime(decided.d.createdAt)}.` : "This version is closed for comments."} />
      {open && (
        <form action={decideCreative} className="card stack" style={{ marginTop: 16, maxWidth: 760 }}>
          <input type="hidden" name="versionId" value={current.v.id} />
          <h2>Your decision on version {current.v.number}</h2>
          <textarea name="note" placeholder="Anything to add (required if you request changes without pinned comments)" style={{ minHeight: 60 }} />
          <div className="row">
            <NamedButton name="decision" value="approved" className="btn primary">Approve version {current.v.number}</NamedButton>
            <NamedButton name="decision" value="changes_requested" className="btn">Request changes</NamedButton>
          </div>
          <p className="hint">Approving signs off this exact version. If you request changes, the team fixes your comments and shares a new version here.</p>
        </form>
      )}
    </>
  );
}
