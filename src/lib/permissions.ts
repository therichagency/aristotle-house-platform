import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "./auth";

export type Role = NonNullable<SessionUser["role"]>;
export type Capability =
  | "accounts:view" | "accounts:edit" | "accounts:export"
  | "pipeline:view" | "pipeline:edit" | "pipeline:export"
  | "brief:edit"
  | "costing:view" | "costing:edit" | "costing:approve"
  | "proposal:edit" | "proposal:issue" | "proposal:view"
  | "project:create" | "project:view" | "project:edit" | "project:budget"
  | "supplier:view" | "supplier:sensitive" | "supplier:manage"
  | "library:edit" | "settings:manage" | "audit:view" | "finance:view" | "creative:manage";

/** The role matrix from docs/ARCHITECTURE.md section 3. One place, used everywhere. */
const MATRIX: Record<Role, Capability[]> = {
  admin: [
    "accounts:view", "accounts:edit", "accounts:export", "pipeline:view", "pipeline:edit", "pipeline:export",
    "brief:edit", "costing:view", "costing:edit", "costing:approve", "proposal:edit", "proposal:issue", "proposal:view",
    "project:create", "project:view", "project:edit", "project:budget", "supplier:view", "supplier:sensitive",
    "supplier:manage", "library:edit", "settings:manage", "audit:view", "finance:view", "creative:manage",
  ],
  sales: [
    "accounts:view", "accounts:edit", "accounts:export", "pipeline:view", "pipeline:edit", "pipeline:export",
    "brief:edit", "costing:view", "proposal:edit", "proposal:issue", "proposal:view", "project:view", "supplier:view",
  ],
  account_manager: [
    "accounts:view", "accounts:edit", "accounts:export", "pipeline:view", "pipeline:edit", "pipeline:export",
    "brief:edit", "costing:view", "costing:edit", "proposal:edit", "proposal:issue", "proposal:view",
    "project:create", "project:view", "project:edit", "supplier:view", "library:edit", "creative:manage",
  ],
  creative: [
    "accounts:view", "pipeline:view", "brief:edit", "proposal:edit", "proposal:view", "project:view",
    "supplier:view", "library:edit", "creative:manage",
  ],
  producer: [
    "accounts:view", "pipeline:view", "brief:edit", "costing:view", "costing:edit", "proposal:edit",
    "proposal:issue", "proposal:view", "project:create", "project:view", "project:edit", "project:budget",
    "supplier:view", "supplier:sensitive", "supplier:manage", "library:edit", "creative:manage",
  ],
  procurement: [
    "accounts:view", "costing:view", "costing:edit", "project:view", "supplier:view", "supplier:sensitive",
    "supplier:manage",
  ],
  finance: [
    "accounts:view", "accounts:export", "pipeline:view", "pipeline:export", "costing:view", "costing:approve",
    "proposal:view", "project:view", "project:budget", "supplier:view", "supplier:sensitive", "audit:view", "finance:view",
  ],
};

export function can(u: SessionUser | null, cap: Capability) {
  if (!u || u.kind !== "internal" || !u.role) return false;
  return MATRIX[u.role].includes(cap);
}

export class Forbidden extends Error { constructor(msg = "You don't have access to this.") { super(msg); } }
export class NotFound extends Error { constructor(msg = "Not found") { super(msg); } }

export function assertCan(u: SessionUser | null, cap: Capability) {
  if (!can(u, cap)) throw new Forbidden();
}

export const roleLabels: Record<Role, string> = {
  admin: "Leadership", sales: "Sales", account_manager: "Account manager", creative: "Creative",
  producer: "Producer", procurement: "Procurement", finance: "Finance",
};

export function matrixFor(role: Role) { return MATRIX[role]; }

/* ----- External scoping ----- */

/** Contact ids this client user can act as. */
export async function clientContactIds(u: SessionUser) {
  if (u.kind !== "client") return [];
  const rows = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.userId, u.id));
  return rows.map((r) => r.id);
}

/** Recipient row if this client may open the version. Null means 404. */
export async function clientRecipientFor(u: SessionUser, versionId: string) {
  if (u.kind !== "client") return null;
  const rows = await db
    .select({ r: schema.proposalRecipients, c: schema.contacts })
    .from(schema.proposalRecipients)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.proposalRecipients.contactId))
    .where(and(eq(schema.proposalRecipients.versionId, versionId), eq(schema.contacts.userId, u.id)))
    .limit(1);
  return rows[0] ?? null;
}

/** The single supplier record a supplier user belongs to. */
export async function supplierIdFor(u: SessionUser) {
  if (u.kind !== "supplier") return null;
  const rows = await db.select({ id: schema.supplierUsers.supplierId }).from(schema.supplierUsers)
    .where(eq(schema.supplierUsers.userId, u.id)).limit(1);
  return rows[0]?.id ?? null;
}

/** A client sees a creative asset only if they are a named contact on its project. */
export async function clientContactForProject(u: SessionUser, projectId: string) {
  if (u.kind !== "client") return null;
  const rows = await db.select({ c: schema.contacts }).from(schema.projectContacts)
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.projectContacts.contactId))
    .where(and(eq(schema.projectContacts.projectId, projectId), eq(schema.contacts.userId, u.id))).limit(1);
  return rows[0]?.c ?? null;
}
