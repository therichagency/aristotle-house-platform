import "server-only";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "./auth";
import { clientContactForProject } from "./permissions";
import type { ReviewComment } from "@/components/ReviewCanvas";

/** Load an asset for a viewer. Clients only ever receive shared versions and never internal notes. */
export async function loadAssetForViewer(u: SessionUser, assetId: string, versionId?: string) {
  if (!/^[0-9a-f-]{36}$/.test(assetId)) return null;
  const [a] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, assetId));
  if (!a) return null;
  const isClient = u.kind === "client";
  if (isClient && !(await clientContactForProject(u, a.projectId))) return null;
  if (u.kind === "supplier") return null;
  const versions = await db.select({ v: schema.creativeVersions, f: schema.files, by: schema.users }).from(schema.creativeVersions)
    .innerJoin(schema.files, eq(schema.files.id, schema.creativeVersions.fileId))
    .leftJoin(schema.users, eq(schema.users.id, schema.creativeVersions.uploadedBy))
    .where(isClient ? and(eq(schema.creativeVersions.assetId, assetId), isNotNull(schema.creativeVersions.sharedAt)) : eq(schema.creativeVersions.assetId, assetId))
    .orderBy(desc(schema.creativeVersions.number));
  if (!versions.length) return isClient ? null : { a, versions, current: null, comments: [] as ReviewComment[], decisions: [] };
  const current = versions.find((x) => x.v.id === versionId) ?? (isClient ? versions[0] : versions.find((x) => x.v.id === a.currentVersionId) ?? versions[0]);
  const rows = await db.select({ c: schema.creativeComments, u: schema.users }).from(schema.creativeComments)
    .innerJoin(schema.users, eq(schema.users.id, schema.creativeComments.userId))
    .where(eq(schema.creativeComments.versionId, current.v.id)).orderBy(asc(schema.creativeComments.createdAt));
  const numbered = rows.map((r, i) => ({ r, n: i + 1 }));
  const comments: ReviewComment[] = numbered.filter(({ r }) => !(isClient && r.c.isInternal)).map(({ r, n }) => ({
    id: r.c.id, n, body: r.c.body, x: r.c.x == null ? null : Number(r.c.x), y: r.c.y == null ? null : Number(r.c.y), t: r.c.timeSeconds == null ? null : Number(r.c.timeSeconds),
    author: r.u.kind === "internal" ? `${r.u.name} · Aristotle House` : r.u.name, fromClient: r.u.kind === "client", isInternal: r.c.isInternal, resolved: !!r.c.resolvedAt, createdAt: r.c.createdAt.toISOString(),
  }));
  const decisions = await db.select({ d: schema.creativeDecisions, u: schema.users }).from(schema.creativeDecisions)
    .innerJoin(schema.users, eq(schema.users.id, schema.creativeDecisions.userId))
    .where(inArray(schema.creativeDecisions.versionId, versions.map((x) => x.v.id))).orderBy(desc(schema.creativeDecisions.createdAt));
  return { a, versions, current, comments, decisions };
}

/** Assets a client can see, across every project they are a named contact on. */
export async function clientAssets(u: SessionUser) {
  if (u.kind !== "client") return [];
  const projects = await db.select({ p: schema.projects }).from(schema.projectContacts)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.projectContacts.projectId))
    .where(eq(schema.contacts.userId, u.id));
  const ids = [...new Set(projects.map((x) => x.p.id))];
  if (!ids.length) return [];
  const assets = await db.select().from(schema.creativeAssets).where(inArray(schema.creativeAssets.projectId, ids)).orderBy(desc(schema.creativeAssets.updatedAt));
  const shared = assets.length ? await db.select({ v: schema.creativeVersions, f: schema.files }).from(schema.creativeVersions)
    .innerJoin(schema.files, eq(schema.files.id, schema.creativeVersions.fileId))
    .where(and(inArray(schema.creativeVersions.assetId, assets.map((a) => a.id)), isNotNull(schema.creativeVersions.sharedAt))).orderBy(desc(schema.creativeVersions.number)) : [];
  return assets.map((a) => ({ a, project: projects.find((x) => x.p.id === a.projectId)!.p, latest: shared.find((s) => s.v.assetId === a.id) })).filter((x) => x.latest);
}
