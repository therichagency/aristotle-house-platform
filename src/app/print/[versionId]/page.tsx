import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { verifyRenderToken } from "@/lib/proposals";
import { ProposalDocument } from "@/components/ProposalDocument";
import { imageUrl, type ClientProposalSnapshot } from "@/lib/proposal-types";
import "@/app/proposal.css";

export const dynamic = "force-dynamic";

/** Rendered only for headless Chrome during PDF export, authorised by a 2-minute signed token. */
export default async function PrintProposal({ params, searchParams }: { params: Promise<{ versionId: string }>; searchParams: Promise<{ t?: string }> }) {
  const { versionId } = await params; const { t } = await searchParams;
  if (!verifyRenderToken(versionId, t)) notFound();
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  if (!v) notFound();
  const snap = v.snapshot as ClientProposalSnapshot;
  const resolve = (ref: string) => {
    const url = imageUrl(ref);
    return url && url.startsWith("/api/files/") ? `${url}?v=${versionId}&rt=${encodeURIComponent(t!)}` : url;
  };
  return (
    <>
      <style>{`html,body{background:${snap.theme === "bone" ? "#F2EFE8" : "#0B0A0F"} !important}`}</style>
      <ProposalDocument snap={snap} mode="print" resolve={resolve} />
    </>
  );
}
