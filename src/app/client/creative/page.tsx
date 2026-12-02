import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { clientAssets } from "@/lib/creative";
import { AssetThumb } from "@/components/AssetThumb";
import { Badge, fmtDate } from "@/components/ui";

export const metadata = { title: "Creative review" };
const LABEL: Record<string, string> = { in_review: "Waiting for your review", changes_requested: "Changes requested", approved: "Approved" };

export default async function ClientCreative() {
  const u = await requireUser();
  const items = await clientAssets(u);
  const waiting = items.filter((x) => x.latest!.v.status === "in_review");
  const rest = items.filter((x) => x.latest!.v.status !== "in_review");
  const Card = ({ x }: { x: (typeof items)[number] }) => (
    <Link href={`/client/creative/${x.a.id}`} className="asset-card">
      <AssetThumb kind={x.a.kind} fileId={x.latest!.f.id} title={x.a.title} />
      <div style={{ padding: 12 }}>
        <div className="readout">{x.project.name} · v{x.latest!.v.number}</div>
        <div style={{ fontWeight: 600, margin: "4px 0 8px" }}>{x.a.title}</div>
        <div className="row between"><Badge s={x.latest!.v.status === "changes_requested" ? "revision_requested" : x.latest!.v.status}>{LABEL[x.latest!.v.status] ?? x.latest!.v.status}</Badge>{x.a.dueDate && x.latest!.v.status === "in_review" && <span className="faint" style={{ fontSize: 12 }}>by {fmtDate(x.a.dueDate, false)}</span>}</div>
      </div>
    </Link>
  );
  return (
    <>
      <div className="readout"><span className="dot" />Creative review</div>
      <h1 style={{ fontSize: 32, margin: "8px 0 20px" }}>Designs and videos</h1>
      {!items.length && <div className="empty">Nothing has been shared for review yet.</div>}
      {waiting.length > 0 && <><h2 style={{ marginBottom: 12 }}>Waiting for you ({waiting.length})</h2><div className="asset-grid" style={{ marginBottom: 28 }}>{waiting.map((x) => <Card key={x.a.id} x={x} />)}</div></>}
      {rest.length > 0 && <><h2 style={{ marginBottom: 12 }}>Everything else</h2><div className="asset-grid">{rest.map((x) => <Card key={x.a.id} x={x} />)}</div></>}
    </>
  );
}
