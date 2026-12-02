import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { hashPassword, verifyPassword } from "./auth-hash";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";

const COOKIE = "ah_session";
const SESSION_DAYS = 14;

export type SessionUser = typeof schema.users.$inferSelect;

export { hashPassword, verifyPassword };

export async function createSession(userId: string) {
  const id = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(schema.sessions).values({ id, userId, expiresAt });
  (await cookies()).set(COOKIE, id, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const c = await cookies();
  const id = c.get(COOKIE)?.value;
  if (id) await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
  c.delete(COOKIE);
}

export async function getUser(): Promise<SessionUser | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  const rows = await db
    .select({ user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0]?.user;
  return u && u.isActive ? u : null;
}

export async function requireUser() {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireInternal() {
  const u = await requireUser();
  if (u.kind !== "internal") redirect(u.kind === "client" ? "/client" : "/supplier");
  return u;
}

export function homeFor(u: SessionUser) {
  return u.kind === "internal" ? "/app" : u.kind === "client" ? "/client" : "/supplier";
}
