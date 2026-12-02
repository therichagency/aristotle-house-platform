import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { can, clientRecipientFor } from "@/lib/permissions";
import { signRenderToken } from "@/lib/proposals";
import { printToPdf } from "@/lib/pdf";
import { audit } from "@/lib/audit";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const u = await getUser();
  const { versionId } = await params;
  if (!u || !/^[0-9a-f-]{36}$/.test(versionId)) return new Response("Not found", { status: 404 });
  const ok = u.kind === "internal" ? can(u, "proposal:view") : u.kind === "client" ? !!(await clientRecipientFor(u, versionId)) : false;
  if (!ok) return new Response("Not found", { status: 404 });
  const [v] = await db.select({ v: schema.proposalVersions, p: schema.proposals }).from(schema.proposalVersions)
    .innerJoin(schema.proposals, eq(schema.proposals.id, schema.proposalVersions.proposalId)).where(eq(schema.proposalVersions.id, versionId));
  if (!v) return new Response("Not found", { status: 404 });
  const origin = process.env.RENDER_ORIGIN ?? new URL(req.url).origin;
  const headers: Record<string, string> = {};
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  try {
    const pdf = await printToPdf(`${origin}/print/${versionId}?t=${encodeURIComponent(signRenderToken(versionId))}`, headers);
    await audit(db, u.id, "proposal.pdf_downloaded", "proposal_version", versionId, `${u.name} downloaded the PDF of ${v.p.ref} v${v.v.number}`);
    return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${v.p.ref}-v${v.v.number}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("PDF export failed", e);
    return new Response("We couldn't generate the PDF just now. Try again in a minute; if it keeps failing, the web proposal link still works.", { status: 503 });
  }
}
