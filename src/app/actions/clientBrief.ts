"use server";
import { insertNotifications } from "@/lib/email";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/counters";
import { str, opt } from "@/lib/form";

export async function submitClientBrief(fd: FormData) {
  const u = await requireUser();
  if (u.kind !== "client") redirect("/");
  const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.userId, u.id)).limit(1);
  if (!c) redirect("/client/brief?error=Your login isn't linked to a client contact yet");
  const title = str(fd, "title");
  if (!title) redirect("/client/brief?error=Give the project a name");
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, c.accountId));
  await db.transaction(async (tx) => {
    const ref = await nextNumber(tx, "opportunity", "AH-O-");
    const [o] = await tx.insert(schema.opportunities).values({ ref, title, accountId: c.accountId, primaryContactId: c.id, ownerId: acc.ownerId, stageKey: "enquiry", source: "inbound", goNoGo: "pending", nextAction: "Review client-submitted brief", nextActionDue: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) }).returning();
    await tx.insert(schema.briefs).values({ opportunityId: o.id, objectives: opt(fd, "objectives"), audience: opt(fd, "audience"), eventFormat: opt(fd, "eventFormat"), dates: opt(fd, "dates"), venues: opt(fd, "venues"), budget: opt(fd, "budget"), deliverables: opt(fd, "deliverables"), successMeasures: opt(fd, "successMeasures"), submittedByUserId: u.id });
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: o.id, kind: "system", body: `Brief submitted by ${u.name} through the client portal`, authorId: u.id });
    if (acc.ownerId) await insertNotifications(tx, { userId: acc.ownerId, title: `New brief from ${acc.name}`, body: title, href: `/app/opportunities/${o.id}/brief` });
    await audit(tx, u.id, "brief.submitted", "opportunity", o.id, `${u.name} submitted a brief: ${title}`);
  });
  redirect("/client?ok=" + encodeURIComponent("Thanks. Your brief is with the team and they'll be in touch shortly."));
}
