"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createInvitation } from "@/lib/invites";
import { getOrg } from "@/lib/org";
import { str, decStr, bool } from "@/lib/form";

export async function saveOrgSettings(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "settings:manage");
  const org = await getOrg();
  const s = org.settings;
  const next = {
    ...s, currency: str(fd, "currency") || s.currency, taxName: str(fd, "taxName") || s.taxName, taxRatePct: decStr(fd, "taxRatePct", s.taxRatePct),
    timezone: str(fd, "timezone") || s.timezone, lowMarginPct: decStr(fd, "lowMarginPct", s.lowMarginPct), maxDiscountPct: decStr(fd, "maxDiscountPct", s.maxDiscountPct),
    fxRates: Object.fromEntries(["SAR", "USD"].map((c) => [c, decStr(fd, `fx_${c}`, s.fxRates?.[c] ?? (c === "SAR" ? "0.9793" : "3.6725"))]).concat([["AED", "1"]])),
    currencies: str(fd, "currencies").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean),
    numbering: { proposal: str(fd, "numProposal") || s.numbering.proposal, project: str(fd, "numProject") || s.numbering.project },
    brand: { ...s.brand, name: str(fd, "brandName") || s.brand.name, proposalFooter: str(fd, "proposalFooter") || s.brand.proposalFooter, textFont: str(fd, "textFont") || s.brand.textFont },
  };
  await db.update(schema.organisations).set({ name: next.brand.name, settings: next }).where(eq(schema.organisations.id, org.id));
  await audit(db, u.id, "settings.updated", "organisation", org.id, "Organisation settings updated", { before: s, after: next });
  redirect("/app/settings?ok=Settings saved");
}

export async function inviteInternalUser(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "settings:manage");
  const email = str(fd, "email").toLowerCase(); const name = str(fd, "name"); const role = str(fd, "role");
  if (!email || !name) redirect("/app/settings?error=Name and email are required");
  const [exists] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (exists) redirect("/app/settings?error=That email already has an account");
  const inv = await db.transaction(async (tx) => {
    await tx.insert(schema.users).values({ email, name, kind: "internal", role: role as "producer", title: str(fd, "title") || null, isActive: true });
    const r = await createInvitation(tx, { email, name, kind: "internal", invitedBy: u.id });
    await audit(tx, u.id, "user.invited", "user", null, `Invited ${name} (${email}) as ${role}`);
    return r;
  });
  redirect(`/app/settings?ok=${encodeURIComponent(`Invitation created. Send ${name} this link: ${inv.url}`)}`);
}

export async function updateUser(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "settings:manage");
  const id = str(fd, "userId");
  if (id === u.id && (!bool(fd, "isActive") || str(fd, "role") !== "admin")) redirect("/app/settings?error=You can't remove your own Leadership access");
  await db.update(schema.users).set({ role: str(fd, "role") as "producer", isActive: bool(fd, "isActive") }).where(eq(schema.users.id, id));
  if (!bool(fd, "isActive")) await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  await audit(db, u.id, "user.updated", "user", id, `Role ${str(fd, "role")}, active ${bool(fd, "isActive")}`);
  redirect("/app/settings?ok=User updated");
}

export async function addRateCardItem(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "library:edit");
  if (!str(fd, "description")) redirect("/app/library");
  await db.insert(schema.rateCardItems).values({ category: str(fd, "category"), description: str(fd, "description"), unit: str(fd, "unit") || "day", costRate: decStr(fd, "costRate"), defaultMarkupPct: decStr(fd, "defaultMarkupPct", "25"), isFee: bool(fd, "isFee") });
  redirect("/app/library?ok=Rate added#rates");
}

export async function toggleRateCardItem(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "library:edit");
  const [r] = await db.select().from(schema.rateCardItems).where(eq(schema.rateCardItems.id, str(fd, "id")));
  await db.update(schema.rateCardItems).set({ isActive: !r.isActive }).where(eq(schema.rateCardItems.id, r.id));
  redirect("/app/library#rates");
}
