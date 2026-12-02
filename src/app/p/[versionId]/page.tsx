import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ProposalDocument } from "@/components/ProposalDocument";
import type { ClientProposalSnapshot } from "@/lib/proposal-types";
import "@/app/proposal.css";

export const metadata = { title: "Proposal" };

export default async function WebProposal({ params }: { params: Promise<{ versionId: string }> }) {
  const u = await requireUser();
  const { versionId } = await params;
  if (u.kind === "client") redirect(`/client/proposals/${versionId}`);
  if (!can(u, "proposal:view") || !/^[0-9a-f-]{36}$/.test(versionId)) notFound();
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  if (!v) notFound();
  return (
    <>
      <div style={{ position: "sticky", top: 0, zIndex: 10, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 16px", background: "#131218", borderBottom: "1px solid #2A2931", fontSize: 13 }}>
        <span className="readout"><span className="dot" />Internal view · exactly what the client sees · status {v.status.replace("_", " ")}</span>
        <a className="btn sm" href={`/api/proposals/${v.id}/pdf`}>Download PDF</a>
      </div>
      <ProposalDocument snap={v.snapshot as ClientProposalSnapshot} />
    </>
  );
}
