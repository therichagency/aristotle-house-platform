import "server-only";
import { inArray } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { appUrl } from "./invites";

/**
 * Email goes out through whichever provider is configured:
 *   RESEND_API_KEY   (Resend)  or  POSTMARK_SERVER_TOKEN (Postmark)
 * plus EMAIL_FROM, e.g. "Aristotle House <studio@aristotlehouse.com>".
 * With neither set, nothing is sent and the in-app notification and on-screen links still work.
 */
export function emailProvider() {
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.POSTMARK_SERVER_TOKEN) return "postmark";
  return null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function brandedHtml(o: { heading: string; body: string; cta?: { label: string; href: string } }) {
  const paras = o.body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;color:#3a3842;font:15px/1.6 Inter,Segoe UI,Arial,sans-serif">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#F2EFE8;padding:32px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0B0A0F;padding:22px 28px;color:#F2EFE8;font:600 16px Arial,sans-serif;letter-spacing:-.02em">Aristotle House<sup style="font-size:8px">&reg;</sup></td></tr>
<tr><td style="height:3px;background:linear-gradient(90deg,#4B2EF5,#FF4FB4,#FF7A5C)"></td></tr>
<tr><td style="padding:30px 28px 10px"><h1 style="margin:0 0 16px;font:600 22px/1.2 Arial,sans-serif;letter-spacing:-.03em;color:#0B0A0F">${esc(o.heading)}</h1>${paras}
${o.cta ? `<p style="margin:22px 0 8px"><a href="${o.cta.href}" style="display:inline-block;background:#4B2EF5;color:#fff;text-decoration:none;font:600 14px Arial,sans-serif;padding:12px 20px;border-radius:9px">${esc(o.cta.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:18px 28px 26px;color:#8b8792;font:12px Arial,sans-serif">Human first. Perceive, understand, build.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail(m: { to: string | string[]; subject: string; heading?: string; body: string; cta?: { label: string; href: string } }) {
  const to = (Array.isArray(m.to) ? m.to : [m.to]).filter(Boolean);
  if (!to.length) return { sent: false as const };
  const from = process.env.EMAIL_FROM ?? "Aristotle House <no-reply@aristotlehouse.com>";
  const cta = m.cta ? { ...m.cta, href: m.cta.href.startsWith("http") ? m.cta.href : appUrl() + m.cta.href } : undefined;
  const html = brandedHtml({ heading: m.heading ?? m.subject, body: m.body, cta });
  const text = `${m.body}${cta ? `\n\n${cta.label}: ${cta.href}` : ""}`;
  const provider = emailProvider();
  try {
    if (provider === "resend") {
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to, subject: m.subject, html, text }) });
      return { sent: r.ok as boolean };
    }
    if (provider === "postmark") {
      const r = await fetch("https://api.postmarkapp.com/email", { method: "POST", headers: { "X-Postmark-Server-Token": process.env.POSTMARK_SERVER_TOKEN!, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ From: from, To: to.join(","), Subject: m.subject, HtmlBody: html, TextBody: text, MessageStream: "outbound" }) });
      return { sent: r.ok as boolean };
    }
  } catch (e) {
    console.error("[email] send failed", e);
    return { sent: false as const };
  }
  console.info(`[email] not configured; would send "${m.subject}" to ${to.join(", ")}`);
  return { sent: false as const };
}

/** In-app notification for each user, plus an email when a provider is configured. */
export async function notifyUsers(tx: Tx | typeof db, userIds: string[], n: { title: string; body?: string; href?: string; email?: boolean }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  await tx.insert(schema.notifications).values(ids.map((userId) => ({ userId, title: n.title, body: n.body ?? null, href: n.href ?? null })));
  if (n.email !== false && emailProvider()) {
    const users = await tx.select({ email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids));
    // fire and forget so a slow provider never blocks the action
    void sendEmail({ to: users.map((u) => u.email), subject: n.title, body: n.body ?? n.title, cta: n.href ? { label: "Open in Aristotle House", href: n.href } : undefined });
  }
}

type NoteRow = { userId: string; title: string; body?: string | null; href?: string | null };
/** Drop-in for tx.insert(schema.notifications).values(...) that also emails when a provider is configured. */
export async function insertNotifications(tx: Tx | typeof db, rows: NoteRow | NoteRow[]) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) return;
  await tx.insert(schema.notifications).values(list.map((r) => ({ userId: r.userId, title: r.title, body: r.body ?? null, href: r.href ?? null })));
  if (!emailProvider()) return;
  const users = await tx.select({ id: schema.users.id, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, [...new Set(list.map((r) => r.userId))]));
  for (const r of list) {
    const to = users.find((u) => u.id === r.userId)?.email;
    if (to) void sendEmail({ to, subject: r.title, body: r.body ?? r.title, cta: r.href ? { label: "Open in Aristotle House", href: r.href } : undefined });
  }
}
