import "server-only";
import crypto from "node:crypto";
import { db, schema, type Tx } from "@/db";
import { sendEmail } from "./email";

export function appUrl() {
  return process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
}

export async function createInvitation(tx: Tx | typeof db, v: {
  email: string; name: string; kind: "client" | "supplier" | "internal"; invitedBy: string; supplierId?: string; contactId?: string;
}) {
  const token = crypto.randomBytes(24).toString("base64url");
  await tx.insert(schema.invitations).values({ token, email: v.email.toLowerCase(), name: v.name, kind: v.kind, invitedBy: v.invitedBy,
    supplierId: v.supplierId, contactId: v.contactId, expiresAt: new Date(Date.now() + 14 * 864e5) });
  const url = `${appUrl()}/invite/${token}`;
  const who = v.kind === "supplier" ? "set up your supplier account and add your price list" : v.kind === "client" ? "view proposals and review creative" : "join the team workspace";
  void sendEmail({ to: v.email, subject: "You're invited to Aristotle House", heading: `Hi ${v.name.split(" ")[0]}, you're invited`, body: `Aristotle House has invited you to ${who}.\n\nThe link below is personal to you and works for 14 days.`, cta: { label: "Accept invitation", href: url } });
  return { token, url };
}
