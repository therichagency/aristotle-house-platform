import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createAsset } from "@/app/actions/creative";
import { AssetThumb } from "@/components/AssetThumb";
import { CreativeUploadField } from "@/components/CreativeUploadField";
import { Badge, fmtDate, ErrorNote, OkNote } from "@/components/ui";

const LABEL: Record<string, string> = { draft: "Not shared yet", in_review: "With client", changes_requested: "Changes requested", approved: "Approved" };

export default async function CreativeList({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; status?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const assets = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.projectId, id)).orderBy(desc(schema.creativeAssets.updatedAt));
  const versions = assets.length ? await db.select().from(schema.creativeVersions).where(inArray(schema.creativeVersions.assetId, assets.map((a) => a.id))) : [];
  const open = assets.length ? await db.select({ c: schema.creativeComments, v: schema.creativeVersions }).from(schema.creativeComments).innerJoin(schema.creativeVersions, eq(schema.creativeVersions.id, schema.creativeComments.versionId)).where(inArray(schema.creativeVersions.assetId, assets.map((a) => a.id))) : [];
  const contacts = await db.select({ c: schema.contacts }).from(schema.projectContacts).innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId)).where(eq(schema.projectContacts.projectId, id));
  const list = assets.filter((a) => !sp.status || a.status === sp.status);
  const count = (s: string) => assets.filter((a) => a.status === s).length;
  return (
    <>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row" style={{ gap: 4 }}>
          <Link className={`btn sm ${!sp.status ? "bone" : ""}`} href="?">All ({assets.length})</Link>
          {["in_review", "changes_requested", "approved", "draft"].map((s) => <Link key={s} className={`btn sm ${sp.status === s ? "bone" : ""}`} href={`?status=${s}`}>{LABEL[s]} ({count(s)})</Link>)}
        </div>
        <span className="faint" style={{ fontSize: 12 }}>Client reviewers: {contacts.map((c) => c.c.name + (c.c.userId ? "" : " (no portal login)")).join(", ") || "none on this project"}</span>
      </div>
      <div className="split">
        <div>
          {!list.length && <div className="empty">No creative here yet. Upload a backdrop, stand design, video edit or PDF to start a review.</div>}
          <div className="asset-grid">
            {list.map((a) => {
              const cur = versions.find((v) => v.id === a.currentVersionId);
              const unresolved = open.filter((x) => x.v.assetId === a.id && x.v.id === a.currentVersionId && !x.c.resolvedAt).length;
              return (
                <Link key={a.id} href={`/app/projects/${id}/creative/${a.id}`} className="asset-card">
                  {cur && <AssetThumb kind={a.kind} fileId={cur.fileId} title={a.title} />}
                  <div style={{ padding: 12 }}>
                    <div className="readout">{a.category ?? a.kind} · v{cur?.number}</div>
                    <div style={{ fontWeight: 600, margin: "4px 0 8px" }}>{a.title}</div>
                    <div className="row between"><Badge s={a.status}>{LABEL[a.status]}</Badge><span className="faint" style={{ fontSize: 12 }}>{unresolved ? `${unresolved} open comment${unresolved > 1 ? "s" : ""}` : a.dueDate ? `due ${fmtDate(a.dueDate, false)}` : ""}</span></div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
        {can(u, "creative:manage") && (
          <form action={createAsset} className="card stack" encType="multipart/form-data">
            <input type="hidden" name="projectId" value={id} />
            <h3>Upload for review</h3>
            <input name="title" placeholder="Title, e.g. Main stage backdrop" />
            <select name="category" defaultValue="Backdrop"><option>Backdrop</option><option>Stand design</option><option>Video edit</option><option>Artwork</option><option>Signage</option><option>Render</option><option>Floor plan</option><option>Social content</option><option>Other</option></select>
            <CreativeUploadField projectId={id} />
            <textarea name="note" placeholder="Note for the client (what to look at)" style={{ minHeight: 60 }} />
            <label className="f"><span>Feedback needed by</span><input type="date" name="dueDate" /></label>
            <label className="row"><input type="checkbox" name="shareNow" defaultChecked /> Share with the client now</label>
            <button className="btn primary">Upload</button>
            <p className="hint">Images, MP4/MOV/WebM video or PDF. Clients only see versions you share.</p>
          </form>
        )}
      </div>
    </>
  );
}
