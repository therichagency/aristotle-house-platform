import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { clientContactIds } from "@/lib/permissions";
import { Badge, fmtDate, OkNote } from "@/components/ui";
import type { ClientProposalSnapshot } from "@/lib/proposal-types";
import { clientAssets } from "@/lib/creative";

export const metadata = { title: "Your proposals" };

export default async function ClientHome({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const ids = await clientContactIds(u);
  const rows = ids.length ? await db.select({ v: schema.proposalVersions, p: schema.proposals, r: schema.proposalRecipients })
    .from(schema.proposalRecipients).innerJoin(schema.proposalVersions, eq(schema.proposalVersions.id, schema.proposalRecipients.versionId))
    .innerJoin(schema.proposals, eq(schema.proposals.id, schema.proposalVersions.proposalId))
    .where(inArray(schema.proposalRecipients.contactId, ids)).orderBy(desc(schema.proposalVersions.issuedAt)) : [];
  const creative = await clientAssets(u);
  const waiting = creative.filter((x) => x.latest?.v.status === "in_review");
  const label: Record<string, string> = { issued: "Awaiting your review", approved: "Approved", superseded: "Replaced by a newer version", revision_requested: "Revision requested" };
  return (
    <>
      <div className="readout"><span className="dot" />Hello {u.name.split(" ")[0]}</div>
      <h1 style={{ fontSize: 34, margin: "8px 0 24px" }}>Your proposals</h1>
      <OkNote m={sp.ok} />
      {waiting.length > 0 && (
        <Link href="/client/creative" className="card row between" style={{ marginBottom: 20, borderColor: "var(--signal)" }}>
          <span><b>{waiting.length} design{waiting.length > 1 ? "s and videos are" : " is"} waiting for your review</b><span className="muted"> · {waiting.map((x) => x.a.title).join(", ")}</span></span>
          <span className="btn primary sm">Review now</span>
        </Link>
      )}
      {!rows.length && <div className="empty">Nothing has been shared with you yet. When Aristotle House issues a proposal to you, it appears here.</div>}
      <div className="grid g2">
        {rows.map(({ v, p }) => {
          const snap = v.snapshot as ClientProposalSnapshot;
          return (
            <Link key={v.id} href={`/client/proposals/${v.id}`} className="card" style={{ padding: 0, overflow: "hidden", opacity: v.status === "superseded" ? 0.6 : 1 }}>
              <div style={{ height: 140, background: `#050408 url(${snap.hero?.startsWith("lib:") ? `/brand/imagery/${snap.hero.slice(4)}.jpg` : `/api/files/${snap.hero}`}) center/cover` }} />
              <div style={{ padding: 16 }}>
                <div className="readout">{p.ref} · version {v.number}</div>
                <h2 style={{ margin: "6px 0 10px" }}>{snap.title}</h2>
                <div className="row between"><Badge s={v.status}>{label[v.status] ?? v.status}</Badge><span className="faint" style={{ fontSize: 12 }}>Issued {fmtDate(v.issuedAt)}</span></div>
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
