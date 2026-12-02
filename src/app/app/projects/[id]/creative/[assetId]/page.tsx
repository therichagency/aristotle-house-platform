import Link from "next/link";
import { notFound } from "next/navigation";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { loadAssetForViewer } from "@/lib/creative";
import { uploadVersion, shareVersion } from "@/app/actions/creative";
import { ReviewCanvas } from "@/components/ReviewCanvas";
import { CreativeUploadField } from "@/components/CreativeUploadField";
import { Badge, fmtDateTime, ErrorNote, OkNote } from "@/components/ui";

const LABEL: Record<string, string> = { draft: "Not shared", in_review: "With client", changes_requested: "Changes requested", approved: "Approved", superseded: "Superseded" };

export default async function AssetPage({ params, searchParams }: { params: Promise<{ id: string; assetId: string }>; searchParams: Promise<{ v?: string; ok?: string; error?: string }> }) {
  const u = await requireInternal();
  const { id, assetId } = await params; const sp = await searchParams;
  const data = await loadAssetForViewer(u, assetId, sp.v);
  if (!data || data.a.projectId !== id || !data.current) notFound();
  const { a, versions, current, comments, decisions } = data;
  const manage = can(u, "creative:manage");
  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <div className="row between" style={{ marginBottom: 12 }}>
        <div>
          <Link className="btn ghost sm" href={`/app/projects/${id}/creative`}>← Creative review</Link>
          <h2 style={{ marginTop: 8 }}>{a.title} <span className="faint" style={{ fontSize: 15 }}>v{current.v.number}</span></h2>
          <div className="row" style={{ marginTop: 6 }}><Badge s={current.v.status}>{LABEL[current.v.status]}</Badge><span className="faint" style={{ fontSize: 12 }}>{a.category} · uploaded by {current.by?.name} {fmtDateTime(current.v.createdAt)}{current.v.sharedAt && ` · shared ${fmtDateTime(current.v.sharedAt)}`}</span></div>
        </div>
        <div className="row">
          <a className="btn sm" href={`/api/files/${current.f.id}`} target="_blank">Open file</a>
          {manage && !current.v.sharedAt && <form action={shareVersion}><input type="hidden" name="versionId" value={current.v.id} /><button className="btn primary sm">Share v{current.v.number} with client</button></form>}
        </div>
      </div>
      {current.v.note && <div className="notice" style={{ marginBottom: 12 }}><b>Version note:</b> {current.v.note}</div>}
      <div className="version-strip" style={{ marginBottom: 14 }}>
        {versions.map((x) => (
          <Link key={x.v.id} href={`?v=${x.v.id}`} className={x.v.id === current.v.id ? "on" : ""}>
            <b>v{x.v.number}</b> <span className="faint">· {LABEL[x.v.status]}</span>
          </Link>
        ))}
      </div>
      <ReviewCanvas versionId={current.v.id} kind={a.kind as "design"} src={`/api/files/${current.f.id}`} comments={comments} canComment canResolve={manage} canInternal />
      <div className="grid g2" style={{ marginTop: 16 }}>
        {manage && (
          <form action={uploadVersion} className="card stack" encType="multipart/form-data">
            <input type="hidden" name="assetId" value={a.id} />
            <h3>Upload version {versions[0].v.number + 1}</h3>
            <CreativeUploadField projectId={id} />
            <textarea name="note" placeholder="What changed, e.g. Logo moved up, warmer palette, comments 1 to 4 fixed" style={{ minHeight: 60 }} />
            <label className="row"><input type="checkbox" name="shareNow" defaultChecked /> Share with the client now</label>
            <div><button className="btn primary">Upload new version</button></div>
          </form>
        )}
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Client decisions</h3>
          {!decisions.length && <p className="faint">No decision yet.</p>}
          <ul className="list-plain">{decisions.map(({ d, u: du }) => <li key={d.id} style={{ fontSize: 13 }}><Badge s={d.decision === "approved" ? "approved" : "revision_requested"}>{d.decision === "approved" ? "approved" : "changes requested"}</Badge> v{versions.find((x) => x.v.id === d.versionId)?.v.number} by {du.name}{d.note && <> · {d.note}</>}<div className="faint" style={{ fontSize: 11 }}>{fmtDateTime(d.createdAt)}</div></li>)}</ul>
        </div>
      </div>
    </>
  );
}
