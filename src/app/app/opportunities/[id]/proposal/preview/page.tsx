import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { buildSnapshot } from "@/lib/proposals";
import { ProposalDocument } from "@/components/ProposalDocument";
import "@/app/proposal.css";

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireInternal();
  assertCan(u, "proposal:view");
  const { id } = await params;
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.opportunityId, id));
  if (!p) notFound();
  const versions = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.proposalId, p.id));
  const snap = await buildSnapshot(p.id, { version: versions.length + 1 });
  return <div style={{ position: "fixed", inset: 0, overflow: "auto", zIndex: 100 }}><ProposalDocument snap={snap} draft /></div>;
}
