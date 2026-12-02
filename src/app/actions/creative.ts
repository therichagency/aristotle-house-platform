"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, max, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireInternal, requireUser } from "@/lib/auth";
import { assertCan, can, clientContactForProject, Forbidden } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { putFile } from "@/lib/storage";
import { str, opt } from "@/lib/form";

const MAX_BYTES = 500 * 1024 * 1024;

function kindFor(contentType: string) {
  if (contentType.startsWith("video/")) return "video";
  if (contentType.startsWith("image/")) return "design";
  if (contentType === "application/pdf") return "document";
  return null;
}

/** Accepts either a file posted with the form, or a file already uploaded straight to Blob storage by the browser. */
async function storeUpload(fd: FormData, assetIdForOwner: string | null, userId: string) {
  const direct = str(fd, "blobPathname");
  if (direct) {
    return { key: direct, name: str(fd, "blobName"), contentType: str(fd, "blobContentType"), size: Number(str(fd, "blobSize")) || 0 };
  }
  const file = fd.get("file") as File | null;
  if (!file || file.size === 0) return null;
  if (file.size > MAX_BYTES) throw new Error("Files are limited to 500 MB.");
  const key = await putFile(file.name, file.type || "application/octet-stream", Buffer.from(await file.arrayBuffer()));
  void assetIdForOwner; void userId;
  return { key, name: file.name, contentType: file.type || "application/octet-stream", size: file.size };
}

export async function createAsset(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "creative:manage");
  const projectId = str(fd, "projectId");
  const back = `/app/projects/${projectId}/creative`;
  const up = await storeUpload(fd, null, u.id);
  if (!up) redirect(`${back}?error=` + encodeURIComponent("Choose a file to upload."));
  const kind = kindFor(up.contentType);
  if (!kind) redirect(`${back}?error=` + encodeURIComponent("Upload an image (JPG, PNG, WebP), a video (MP4, MOV, WebM) or a PDF."));
  const title = str(fd, "title") || up.name.replace(/\.[^.]+$/, "");
  const assetId = await db.transaction(async (tx) => {
    const [a] = await tx.insert(schema.creativeAssets).values({ projectId, title, kind, category: opt(fd, "category"), description: opt(fd, "description"), dueDate: opt(fd, "dueDate"), createdBy: u.id }).returning();
    const [f] = await tx.insert(schema.files).values({ ownerType: "creative_asset", ownerId: a.id, name: up.name, contentType: up.contentType, size: up.size, storageKey: up.key, visibility: "client", uploadedBy: u.id }).returning();
    const [v] = await tx.insert(schema.creativeVersions).values({ assetId: a.id, number: 1, fileId: f.id, note: opt(fd, "note") ?? "First version", uploadedBy: u.id }).returning();
    await tx.update(schema.creativeAssets).set({ currentVersionId: v.id }).where(eq(schema.creativeAssets.id, a.id));
    await audit(tx, u.id, "creative.created", "creative_asset", a.id, `Uploaded ${kind} "${title}" v1`);
    return a.id;
  });
  if (fd.get("shareNow") === "on") {
    const [v] = await db.select().from(schema.creativeVersions).where(eq(schema.creativeVersions.assetId, assetId));
    await doShare(v.id, u.id);
  }
  redirect(`/app/projects/${projectId}/creative/${assetId}`);
}

export async function uploadVersion(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "creative:manage");
  const assetId = str(fd, "assetId");
  const [a] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, assetId));
  const back = `/app/projects/${a.projectId}/creative/${assetId}`;
  const up = await storeUpload(fd, assetId, u.id);
  if (!up) redirect(`${back}?error=` + encodeURIComponent("Choose a file to upload."));
  if (kindFor(up.contentType) !== a.kind) redirect(`${back}?error=` + encodeURIComponent(`This asset is a ${a.kind}. Upload the same kind of file for a new version.`));
  const newId = await db.transaction(async (tx) => {
    const [{ m }] = await tx.select({ m: max(schema.creativeVersions.number) }).from(schema.creativeVersions).where(eq(schema.creativeVersions.assetId, assetId));
    const [f] = await tx.insert(schema.files).values({ ownerType: "creative_asset", ownerId: assetId, name: up.name, contentType: up.contentType, size: up.size, storageKey: up.key, visibility: "client", uploadedBy: u.id }).returning();
    const [v] = await tx.insert(schema.creativeVersions).values({ assetId, number: (m ?? 0) + 1, fileId: f.id, note: opt(fd, "note"), uploadedBy: u.id }).returning();
    await tx.update(schema.creativeAssets).set({ currentVersionId: v.id, updatedAt: new Date(), status: a.status === "approved" ? "draft" : a.status }).where(eq(schema.creativeAssets.id, assetId));
    await audit(tx, u.id, "creative.version_uploaded", "creative_asset", assetId, `Uploaded v${v.number} of "${a.title}"${v.note ? ": " + v.note : ""}`);
    return v.id;
  });
  if (fd.get("shareNow") === "on") await doShare(newId, u.id);
  redirect(`${back}?v=${newId}&ok=` + encodeURIComponent(fd.get("shareNow") === "on" ? "New version uploaded and shared with the client" : "New version uploaded. Share it when it's ready."));
}

async function doShare(versionId: string, userId: string) {
  const [v] = await db.select().from(schema.creativeVersions).where(eq(schema.creativeVersions.id, versionId));
  const [a] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, v.assetId));
  await db.transaction(async (tx) => {
    await tx.update(schema.creativeVersions).set({ status: "superseded" })
      .where(and(eq(schema.creativeVersions.assetId, a.id), ne(schema.creativeVersions.id, v.id), inArray(schema.creativeVersions.status, ["in_review", "changes_requested", "draft"])));
    await tx.update(schema.creativeVersions).set({ sharedAt: v.sharedAt ?? new Date(), sharedBy: userId, status: "in_review" }).where(eq(schema.creativeVersions.id, v.id));
    await tx.update(schema.creativeAssets).set({ status: "in_review", currentVersionId: v.id, updatedAt: new Date() }).where(eq(schema.creativeAssets.id, a.id));
    const contacts = await tx.select({ c: schema.contacts }).from(schema.projectContacts).innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId)).where(eq(schema.projectContacts.projectId, a.projectId));
    const users = contacts.map((x) => x.c.userId).filter(Boolean) as string[];
    if (users.length) await tx.insert(schema.notifications).values(users.map((uid) => ({ userId: uid, title: `Ready for review: ${a.title}`, body: `Version ${v.number}${v.note ? ": " + v.note : ""}`, href: `/client/creative/${a.id}` })));
    await audit(tx, userId, "creative.shared", "creative_version", v.id, `Shared "${a.title}" v${v.number} with the client`);
  });
}

export async function shareVersion(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "creative:manage");
  const versionId = str(fd, "versionId");
  await doShare(versionId, u.id);
  const [v] = await db.select({ a: schema.creativeAssets }).from(schema.creativeVersions).innerJoin(schema.creativeAssets, eq(schema.creativeAssets.id, schema.creativeVersions.assetId)).where(eq(schema.creativeVersions.id, versionId));
  redirect(`/app/projects/${v.a.projectId}/creative/${v.a.id}?v=${versionId}&ok=` + encodeURIComponent("Shared with the client"));
}

/** Who may see and comment on a version. Clients only on shared versions of projects they are named on. */
async function accessFor(versionId: string) {
  const u = await requireUser();
  const [row] = await db.select({ v: schema.creativeVersions, a: schema.creativeAssets }).from(schema.creativeVersions)
    .innerJoin(schema.creativeAssets, eq(schema.creativeAssets.id, schema.creativeVersions.assetId)).where(eq(schema.creativeVersions.id, versionId));
  if (!row) throw new Forbidden("Not found");
  if (u.kind === "internal") {
    if (!can(u, "project:view")) throw new Forbidden();
    return { u, ...row, contact: null };
  }
  if (u.kind === "client" && row.v.sharedAt) {
    const contact = await clientContactForProject(u, row.a.projectId);
    if (contact) return { u, ...row, contact };
  }
  throw new Forbidden("Not found");
}

const CommentInput = z.object({
  versionId: z.string().uuid(), body: z.string().trim().min(1, "Write a comment").max(4000),
  x: z.number().min(0).max(100).nullable(), y: z.number().min(0).max(100).nullable(), timeSeconds: z.number().min(0).max(86400).nullable(),
  isInternal: z.boolean().optional(),
});

export async function addCreativeComment(input: z.infer<typeof CommentInput>): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = CommentInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid comment" };
  try {
    const { u, v, a } = await accessFor(p.data.versionId);
    const internalNote = u.kind === "internal" && !!p.data.isInternal;
    await db.transaction(async (tx) => {
      await tx.insert(schema.creativeComments).values({ versionId: v.id, userId: u.id, body: p.data.body, x: p.data.x?.toFixed(3) ?? null, y: p.data.y?.toFixed(3) ?? null, timeSeconds: p.data.timeSeconds?.toFixed(3) ?? null, isInternal: internalNote });
      if (u.kind === "client") {
        const members = await tx.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, a.projectId));
        if (members.length) await tx.insert(schema.notifications).values(members.map((m) => ({ userId: m.userId, title: `Client comment on ${a.title} v${v.number}`, body: p.data.body.slice(0, 200), href: `/app/projects/${a.projectId}/creative/${a.id}?v=${v.id}` })));
      } else if (!internalNote && v.sharedAt) {
        const contacts = await tx.select({ c: schema.contacts }).from(schema.projectContacts).innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId)).where(eq(schema.projectContacts.projectId, a.projectId));
        const ids = contacts.map((x) => x.c.userId).filter(Boolean) as string[];
        if (ids.length) await tx.insert(schema.notifications).values(ids.map((uid) => ({ userId: uid, title: `Reply on ${a.title}`, body: p.data.body.slice(0, 200), href: `/client/creative/${a.id}?v=${v.id}` })));
      }
    });
    revalidatePath(`/app/projects/${a.projectId}/creative/${a.id}`);
    revalidatePath(`/client/creative/${a.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Forbidden ? "You can't comment on this." : "Couldn't save the comment. Try again." };
  }
}

export async function setCommentResolved(commentId: string, resolved: boolean): Promise<{ ok: boolean }> {
  const u = await requireInternal();
  assertCan(u, "creative:manage");
  const [c] = await db.select().from(schema.creativeComments).where(eq(schema.creativeComments.id, commentId));
  if (!c) return { ok: false };
  await db.update(schema.creativeComments).set(resolved ? { resolvedAt: new Date(), resolvedBy: u.id } : { resolvedAt: null, resolvedBy: null }).where(eq(schema.creativeComments.id, commentId));
  const [a] = await db.select({ a: schema.creativeAssets }).from(schema.creativeVersions).innerJoin(schema.creativeAssets, eq(schema.creativeAssets.id, schema.creativeVersions.assetId)).where(eq(schema.creativeVersions.id, c.versionId));
  revalidatePath(`/app/projects/${a.a.projectId}/creative/${a.a.id}`);
  revalidatePath(`/client/creative/${a.a.id}`);
  return { ok: true };
}

/** Client decision on one specific version. */
export async function decideCreative(fd: FormData) {
  const versionId = str(fd, "versionId"); const decision = str(fd, "decision");
  let ctx;
  try { ctx = await accessFor(versionId); } catch { redirect("/client/creative"); }
  const { u, v, a, contact } = ctx;
  const back = `/client/creative/${a.id}?v=${v.id}`;
  if (u.kind !== "client" || !contact) redirect(back);
  if (!["approved", "changes_requested"].includes(decision)) redirect(back);
  if (v.status !== "in_review") redirect(`${back}&error=` + encodeURIComponent(v.status === "superseded" ? "A newer version has been shared. Review the latest one." : "This version has already been decided."));
  if (decision === "changes_requested" && !str(fd, "note")) {
    const open = await db.select().from(schema.creativeComments).where(and(eq(schema.creativeComments.versionId, v.id), eq(schema.creativeComments.userId, u.id)));
    if (!open.length) redirect(`${back}&error=` + encodeURIComponent("Add a comment on the design or a note saying what to change."));
  }
  await db.transaction(async (tx) => {
    await tx.insert(schema.creativeDecisions).values({ versionId: v.id, userId: u.id, contactId: contact.id, decision, note: opt(fd, "note") });
    await tx.update(schema.creativeVersions).set({ status: decision }).where(eq(schema.creativeVersions.id, v.id));
    await tx.update(schema.creativeAssets).set({ status: decision, updatedAt: new Date() }).where(eq(schema.creativeAssets.id, a.id));
    const members = await tx.select().from(schema.projectMembers).where(eq(schema.projectMembers.projectId, a.projectId));
    if (members.length) await tx.insert(schema.notifications).values(members.map((m) => ({ userId: m.userId, title: `${decision === "approved" ? "Approved" : "Changes requested"}: ${a.title} v${v.number}`, body: `${u.name}${str(fd, "note") ? ": " + str(fd, "note") : ""}`, href: `/app/projects/${a.projectId}/creative/${a.id}?v=${v.id}` })));
    await audit(tx, u.id, decision === "approved" ? "creative.approved" : "creative.changes_requested", "creative_version", v.id, `${u.name} ${decision === "approved" ? "approved" : "requested changes to"} "${a.title}" v${v.number}${str(fd, "note") ? ": " + str(fd, "note") : ""}`);
  });
  redirect(`${back}&ok=` + encodeURIComponent(decision === "approved" ? `Approved. Thank you, the team has been notified.` : "Thanks. Your comments are with the team and they'll share a new version."));
}
