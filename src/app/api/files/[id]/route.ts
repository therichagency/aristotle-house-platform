import { and, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { can, clientContactIds, supplierIdFor, clientContactForProject } from "@/lib/permissions";
import { fileResponse } from "@/lib/storage";
import { verifyRenderToken } from "@/lib/proposals";

/** Every file download is checked against the record that owns it. Unknown or unauthorised files are 404. */
async function allowed(u: NonNullable<Awaited<ReturnType<typeof getUser>>>, f: typeof schema.files.$inferSelect) {
  if (u.kind === "internal") {
    if (f.ownerType === "supplier") return can(u, "supplier:view") && (f.visibility !== "sensitive" || can(u, "supplier:sensitive"));
    return true;
  }
  if (u.kind === "supplier") {
    const sid = await supplierIdFor(u);
    return f.ownerType === "supplier" && f.ownerId === sid;
  }
  // clients: only client-visible files attached to proposal content they have been sent
  if (f.visibility !== "client") return false;
  const contactIds = await clientContactIds(u);
  if (!contactIds.length) return false;
  if (f.ownerType === "creative_asset") {
    // only files of versions that were shared, on projects where this client is a named contact
    const [ver] = await db.select({ v: schema.creativeVersions, a: schema.creativeAssets }).from(schema.creativeVersions)
      .innerJoin(schema.creativeAssets, eq(schema.creativeAssets.id, schema.creativeVersions.assetId))
      .where(and(eq(schema.creativeVersions.fileId, f.id), isNotNull(schema.creativeVersions.sharedAt))).limit(1);
    return !!ver && !!(await clientContactForProject(u, ver.a.projectId));
  }
  if (f.ownerType === "proposal") {
    for (const cid of contactIds) {
      const rows = await db.select({ id: schema.proposalRecipients.id }).from(schema.proposalRecipients)
        .innerJoin(schema.proposalVersions, eq(schema.proposalVersions.id, schema.proposalRecipients.versionId))
        .where(and(eq(schema.proposalVersions.proposalId, f.ownerId), eq(schema.proposalRecipients.contactId, cid))).limit(1);
      if (rows.length) return true;
    }
  }
  return false;
}

/** Headless PDF rendering: a valid render token for a version unlocks only images that version's snapshot uses. */
async function allowedByRenderToken(req: Request, fileId: string) {
  const url = new URL(req.url);
  const v = url.searchParams.get("v"); const rt = url.searchParams.get("rt");
  if (!v || !rt || !verifyRenderToken(v, rt)) return false;
  const [ver] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, v));
  return !!ver && JSON.stringify(ver.snapshot).includes(fileId);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [f] = await db.select().from(schema.files).where(eq(schema.files.id, id));
  if (!f) return new Response("Not found", { status: 404 });
  const ok = u ? await allowed(u, f) : await allowedByRenderToken(req, f.id);
  if (!ok) return new Response("Not found", { status: 404 });
  const r = await fileResponse(f.storageKey, f.contentType, req.headers.get("range"));
  if (r.status === 404) return new Response("Not found", { status: 404 });
  const inline = /^(image|video|audio)\//.test(f.contentType) || f.contentType === "application/pdf";
  return new Response(r.body, {
    status: r.status,
    headers: {
      ...r.headers, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.name.replace(/[^\w.\- ]+/g, "_")}"`,
    },
  });
}
