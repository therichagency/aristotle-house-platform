"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createInvitation } from "@/lib/invites";
import { str } from "@/lib/form";

export async function inviteClientContact(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, str(fd, "contactId")));
  if (!c || !c.email) redirect("/app/accounts");
  const inv = await db.transaction(async (tx) => {
    const r = await createInvitation(tx, { email: c.email!, name: c.name, kind: "client", invitedBy: u.id, contactId: c.id });
    await audit(tx, u.id, "client.invited", "contact", c.id, `Invited ${c.name} to the client portal`);
    return r;
  });
  redirect(`/app/accounts/${c.accountId}?invite=${encodeURIComponent(inv.url)}`);
}
