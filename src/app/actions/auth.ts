"use server";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { createSession, destroySession, hashPassword, homeFor, verifyPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/form";

export async function login(fd: FormData) {
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  const next = str(fd, "next");
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!u || !u.passwordHash || !u.isActive || !(await verifyPassword(password, u.passwordHash))) {
    redirect(`/login?error=1${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  }
  await createSession(u.id);
  redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(u));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function acceptInvitation(fd: FormData) {
  const token = str(fd, "token");
  const password = str(fd, "password");
  if (password.length < 10) redirect(`/invite/${token}?error=short`);
  const [inv] = await db.select().from(schema.invitations).where(and(
    eq(schema.invitations.token, token), isNull(schema.invitations.acceptedAt),
    isNull(schema.invitations.revokedAt), gt(schema.invitations.expiresAt, new Date()),
  )).limit(1);
  if (!inv) redirect(`/invite/${token}?error=invalid`);

  const userId = await db.transaction(async (tx) => {
    const email = inv.email.toLowerCase();
    let [u] = await tx.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const passwordHash = await hashPassword(password);
    if (u) {
      await tx.update(schema.users).set({ passwordHash, isActive: true }).where(eq(schema.users.id, u.id));
    } else {
      [u] = await tx.insert(schema.users).values({ email, name: inv.name, kind: inv.kind, passwordHash }).returning();
    }
    if (inv.kind === "supplier" && inv.supplierId) {
      await tx.insert(schema.supplierUsers).values({ supplierId: inv.supplierId, userId: u.id }).onConflictDoNothing();
      await tx.update(schema.suppliers).set({ status: "pending" })
        .where(and(eq(schema.suppliers.id, inv.supplierId), eq(schema.suppliers.status, "invited")));
    }
    if (inv.kind === "client" && inv.contactId) {
      await tx.update(schema.contacts).set({ userId: u.id }).where(eq(schema.contacts.id, inv.contactId));
    }
    await tx.update(schema.invitations).set({ acceptedAt: new Date() }).where(eq(schema.invitations.id, inv.id));
    await audit(tx, u.id, "invitation.accepted", "invitation", inv.id, `${inv.name} accepted a ${inv.kind} invitation`);
    return u.id;
  });
  await createSession(userId);
  redirect(inv.kind === "supplier" ? "/supplier" : inv.kind === "client" ? "/client" : "/app");
}
