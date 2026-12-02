"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, ilike, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/counters";
import { str, opt, decStr, intOr, bool } from "@/lib/form";
import { getStages } from "@/lib/org";
import { putFile } from "@/lib/storage";

export async function createEnquiry(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const accountId = str(fd, "accountId");
  const newAccount = str(fd, "newAccountName");
  const title = str(fd, "title");
  if (!title || (!accountId && !newAccount)) redirect("/app/pipeline/new?error=" + encodeURIComponent("Add a title and pick or name an account."));
  const id = await db.transaction(async (tx) => {
    let accId = accountId;
    if (!accId) {
      // reuse an exact-name match rather than creating a duplicate
      const [existing] = await tx.select().from(schema.accounts).where(ilike(schema.accounts.name, newAccount)).limit(1);
      if (existing) accId = existing.id;
      else {
        const [a] = await tx.insert(schema.accounts).values({ name: newAccount, kind: "prospect", ownerId: str(fd, "ownerId") || u.id, leadSource: str(fd, "source") }).returning();
        accId = a.id;
        await audit(tx, u.id, "account.created", "account", a.id, `Created account ${a.name}`);
      }
    }
    let contactId: string | null = null;
    const cName = str(fd, "contactName");
    if (cName) {
      const [c] = await tx.insert(schema.contacts).values({ accountId: accId, name: cName, email: opt(fd, "contactEmail")?.toLowerCase(), phone: opt(fd, "contactPhone"), title: opt(fd, "contactTitle"), isDecisionMaker: bool(fd, "contactDecisionMaker") }).returning();
      contactId = c.id;
    }
    const ref = await nextNumber(tx, "opportunity", "AH-O-");
    const [o] = await tx.insert(schema.opportunities).values({
      ref, title, accountId: accId, primaryContactId: contactId, ownerId: str(fd, "ownerId") || u.id,
      stageKey: "enquiry", source: str(fd, "source") || "inbound", value: decStr(fd, "value"), probability: 10,
      eventDate: opt(fd, "eventDate"), pitchDeadline: opt(fd, "pitchDeadline"), expectedCloseDate: opt(fd, "expectedCloseDate"),
      nextAction: opt(fd, "nextAction"), nextActionDue: opt(fd, "nextActionDue"), goNoGo: "pending",
    }).returning();
    await tx.insert(schema.briefs).values({ opportunityId: o.id });
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: o.id, kind: "system", body: `Enquiry logged (${o.source})${str(fd, "notes") ? ": " + str(fd, "notes") : ""}`, authorId: u.id });
    await audit(tx, u.id, "opportunity.created", "opportunity", o.id, `Logged enquiry ${ref} ${title}`);
    return o.id;
  });
  redirect(`/app/opportunities/${id}`);
}

export async function updateOpportunity(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id");
  const stages = await getStages();
  const stageKey = str(fd, "stageKey");
  const stage = stages.find((s) => s.key === stageKey);
  const [before] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  if (!before) redirect("/app/pipeline");
  const probability = stage && stageKey !== before.stageKey ? stage.defaultProbability : intOr(fd, "probability", before.probability);
  if (stage?.isLost && !str(fd, "winLossReason")) redirect(`/app/opportunities/${id}?error=` + encodeURIComponent("Add a loss reason before marking the opportunity lost."));
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({
      title: str(fd, "title") || before.title, ownerId: opt(fd, "ownerId"), stageKey: stage ? stageKey : before.stageKey,
      source: str(fd, "source") || before.source, value: decStr(fd, "value", before.value), probability,
      expectedCloseDate: opt(fd, "expectedCloseDate"), pitchDeadline: opt(fd, "pitchDeadline"), eventDate: opt(fd, "eventDate"),
      nextAction: opt(fd, "nextAction"), nextActionDue: opt(fd, "nextActionDue"), winLossReason: opt(fd, "winLossReason"),
      primaryContactId: opt(fd, "primaryContactId"), lastActivityAt: new Date(), updatedAt: new Date(),
      ...(stage && stageKey !== before.stageKey ? { closedAt: stage.isWon || stage.isLost ? new Date() : null } : {}),
    }).where(eq(schema.opportunities.id, id));
    if (stage && stageKey !== before.stageKey) {
      await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: `Stage moved from ${before.stageKey.replace(/_/g, " ")} to ${stage.name}`, authorId: u.id });
      await audit(tx, u.id, "opportunity.stage", "opportunity", id, `Stage ${before.stageKey} -> ${stageKey}`);
    }
  });
  revalidatePath(`/app/opportunities/${id}`);
  redirect(`/app/opportunities/${id}?ok=Saved`);
}

export async function moveStage(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id"); const stageKey = str(fd, "stageKey");
  const stage = (await getStages()).find((s) => s.key === stageKey);
  if (!stage || stage.isLost) redirect(`/app/opportunities/${id}`);
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({ stageKey, probability: stage.defaultProbability, lastActivityAt: new Date(), closedAt: stage.isWon ? new Date() : null }).where(eq(schema.opportunities.id, id));
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: `Stage moved to ${stage.name}`, authorId: u.id });
  });
  revalidatePath("/app/pipeline");
  revalidatePath(`/app/opportunities/${id}`);
}

export async function setGoNoGo(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id"); const decision = str(fd, "decision");
  if (!["go", "no_go", "pending"].includes(decision)) return;
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({ goNoGo: decision, goNoGoNote: opt(fd, "note"), lastActivityAt: new Date(),
      ...(decision === "go" ? { stageKey: "qualifying", probability: 20 } : {}) }).where(eq(schema.opportunities.id, id));
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: `Go/no-go: ${decision.replace("_", "-")}${str(fd, "note") ? " - " + str(fd, "note") : ""}`, authorId: u.id });
    await audit(tx, u.id, "opportunity.go_no_go", "opportunity", id, `Go/no-go decision: ${decision}`);
  });
  redirect(`/app/opportunities/${id}`);
}

const BRIEF_FIELDS = ["objectives", "audience", "eventFormat", "dates", "venues", "budget", "scope", "deliverables", "brandGuidelines", "clientDependencies", "successMeasures"] as const;

export async function saveBrief(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "brief:edit");
  const id = str(fd, "opportunityId");
  const values = Object.fromEntries(BRIEF_FIELDS.map((k) => [k, opt(fd, k)]));
  await db.insert(schema.briefs).values({ opportunityId: id, ...values, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.briefs.opportunityId, set: { ...values, updatedAt: new Date() } });
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, id));
  if (o && (o.stageKey === "enquiry" || o.stageKey === "qualifying")) {
    await db.update(schema.opportunities).set({ stageKey: "briefed", probability: 30, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, id));
  }
  await db.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: "Brief updated", authorId: u.id });
  redirect(`/app/opportunities/${id}/brief?ok=Brief saved`);
}

export async function addActivity(fd: FormData) {
  const u = await requireInternal();
  const entityType = str(fd, "entityType"); const entityId = str(fd, "entityId");
  const body = str(fd, "body");
  if (!body) return;
  await db.insert(schema.activities).values({ entityType, entityId, kind: str(fd, "kind") || "note", body, authorId: u.id });
  if (entityType === "opportunity") await db.update(schema.opportunities).set({ lastActivityAt: new Date() }).where(eq(schema.opportunities.id, entityId));
  revalidatePath(str(fd, "back") || "/app");
}

export async function addConcept(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "brief:edit");
  const id = str(fd, "opportunityId");
  if (!str(fd, "title")) return;
  await db.insert(schema.creativeConcepts).values({ opportunityId: id, title: str(fd, "title"), summary: opt(fd, "summary") });
  revalidatePath(`/app/opportunities/${id}/brief`);
}

export async function uploadFile(fd: FormData) {
  const u = await requireInternal();
  const file = fd.get("file") as File | null;
  const ownerType = str(fd, "ownerType"); const ownerId = str(fd, "ownerId");
  if (!file || file.size === 0) return;
  if (file.size > 10 * 1024 * 1024) throw new Error("Files are limited to 10 MB in this release.");
  const key = await putFile(file.name, file.type || "application/octet-stream", Buffer.from(await file.arrayBuffer()));
  await db.insert(schema.files).values({ ownerType, ownerId, name: file.name, contentType: file.type || "application/octet-stream", size: file.size, storageKey: key, visibility: str(fd, "visibility") || "internal", uploadedBy: u.id });
  revalidatePath(str(fd, "back") || "/app");
}

/* ---------- Accounts and contacts ---------- */

export async function createAccount(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const name = str(fd, "name");
  if (!name) redirect("/app/accounts/new?error=Name is required");
  const [a] = await db.insert(schema.accounts).values({
    name, kind: (str(fd, "kind") || "prospect") as "prospect", parentAccountId: opt(fd, "parentAccountId"),
    industry: opt(fd, "industry"), website: opt(fd, "website"), city: opt(fd, "city"), country: opt(fd, "country"),
    ownerId: opt(fd, "ownerId") ?? u.id, leadSource: opt(fd, "leadSource"), notes: opt(fd, "notes"),
  }).returning();
  await audit(db, u.id, "account.created", "account", a.id, `Created account ${name}`);
  redirect(`/app/accounts/${a.id}`);
}

export async function updateAccount(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const id = str(fd, "id");
  await db.update(schema.accounts).set({
    name: str(fd, "name"), kind: str(fd, "kind") as "client", parentAccountId: opt(fd, "parentAccountId"),
    industry: opt(fd, "industry"), website: opt(fd, "website"), city: opt(fd, "city"), country: opt(fd, "country"),
    ownerId: opt(fd, "ownerId"), leadSource: opt(fd, "leadSource"), notes: opt(fd, "notes"), updatedAt: new Date(),
  }).where(eq(schema.accounts.id, id));
  redirect(`/app/accounts/${id}?ok=Saved`);
}

export async function addContact(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const accountId = str(fd, "accountId");
  if (!str(fd, "name")) return;
  await db.insert(schema.contacts).values({
    accountId, name: str(fd, "name"), email: opt(fd, "email")?.toLowerCase(), phone: opt(fd, "phone"), title: opt(fd, "title"),
    isDecisionMaker: bool(fd, "isDecisionMaker"), isProcurement: bool(fd, "isProcurement"),
  });
  revalidatePath(`/app/accounts/${accountId}`);
}

export async function addBrand(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const accountId = str(fd, "accountId");
  if (!str(fd, "name")) return;
  await db.insert(schema.brands).values({ accountId, name: str(fd, "name"), guidelinesUrl: opt(fd, "guidelinesUrl") });
  revalidatePath(`/app/accounts/${accountId}`);
}

export async function addBillingEntity(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const accountId = str(fd, "accountId");
  if (!str(fd, "legalName")) return;
  await db.insert(schema.billingEntities).values({ accountId, legalName: str(fd, "legalName"), trn: opt(fd, "trn"), address: opt(fd, "address"), paymentTermsDays: intOr(fd, "paymentTermsDays", 30) });
  revalidatePath(`/app/accounts/${accountId}`);
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = ""; if (row.some((x) => x.trim())) rows.push(row); row = [];
    } else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** CSV columns: account, kind, industry, city, country, website, contact_name, contact_email, contact_phone, contact_title */
export async function importAccountsCsv(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const file = fd.get("file") as File | null;
  if (!file || file.size === 0) redirect("/app/accounts/import?error=Choose a CSV file");
  const rows = parseCsv(await file.text());
  const [head, ...data] = rows;
  const idx = (k: string) => head.findIndex((h) => h.trim().toLowerCase() === k);
  if (idx("account") < 0) redirect("/app/accounts/import?error=" + encodeURIComponent("The first row must include an 'account' column."));
  let accountsCreated = 0, contactsCreated = 0, skipped = 0;
  await db.transaction(async (tx) => {
    for (const r of data) {
      const g = (k: string) => (idx(k) >= 0 ? (r[idx(k)] ?? "").trim() : "");
      const name = g("account");
      if (!name) { skipped++; continue; }
      let [acc] = await tx.select().from(schema.accounts).where(ilike(schema.accounts.name, name)).limit(1);
      if (!acc) {
        [acc] = await tx.insert(schema.accounts).values({ name, kind: (["prospect", "client", "agency", "partner"].includes(g("kind")) ? g("kind") : "prospect") as "prospect", industry: g("industry") || null, city: g("city") || null, country: g("country") || null, website: g("website") || null, ownerId: u.id, leadSource: "CSV import" }).returning();
        accountsCreated++;
      }
      const cn = g("contact_name");
      if (cn) {
        const email = g("contact_email").toLowerCase() || null;
        const dupe = email ? await tx.select().from(schema.contacts).where(eq(schema.contacts.email, email)).limit(1) : [];
        if (dupe.length) { skipped++; continue; }
        await tx.insert(schema.contacts).values({ accountId: acc.id, name: cn, email, phone: g("contact_phone") || null, title: g("contact_title") || null });
        contactsCreated++;
      }
    }
    await audit(tx, u.id, "accounts.imported", "account", null, `CSV import: ${accountsCreated} accounts, ${contactsCreated} contacts, ${skipped} skipped`);
  });
  redirect(`/app/accounts?ok=${encodeURIComponent(`Imported ${accountsCreated} accounts and ${contactsCreated} contacts. ${skipped} rows skipped as duplicates or blank.`)}`);
}

export async function mergeAccounts(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const keepId = str(fd, "keepId"); const dropId = str(fd, "dropId");
  if (!keepId || !dropId || keepId === dropId) redirect("/app/accounts/duplicates");
  await db.transaction(async (tx) => {
    for (const t of [schema.contacts, schema.brands, schema.billingEntities, schema.opportunities, schema.projects] as const) {
      await tx.update(t).set({ accountId: keepId } as never).where(eq(t.accountId, dropId));
    }
    await tx.update(schema.accounts).set({ parentAccountId: keepId }).where(eq(schema.accounts.parentAccountId, dropId));
    await tx.execute(sql`update activities set entity_id = ${keepId} where entity_type = 'account' and entity_id = ${dropId}`);
    const [drop] = await tx.select().from(schema.accounts).where(eq(schema.accounts.id, dropId));
    await tx.delete(schema.accounts).where(eq(schema.accounts.id, dropId));
    await audit(tx, u.id, "account.merged", "account", keepId, `Merged ${drop?.name ?? dropId} into this account`);
  });
  redirect(`/app/accounts/${keepId}?ok=Accounts merged`);
}

export async function mergeContacts(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const keepId = str(fd, "keepId"); const dropId = str(fd, "dropId");
  if (!keepId || !dropId || keepId === dropId) redirect("/app/accounts/duplicates");
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({ primaryContactId: keepId }).where(eq(schema.opportunities.primaryContactId, dropId));
    await tx.update(schema.proposalRecipients).set({ contactId: keepId }).where(eq(schema.proposalRecipients.contactId, dropId));
    await tx.update(schema.projectContacts).set({ contactId: keepId }).where(eq(schema.projectContacts.contactId, dropId));
    await tx.delete(schema.contacts).where(and(eq(schema.contacts.id, dropId)));
    await audit(tx, u.id, "contact.merged", "contact", keepId, `Merged duplicate contact`);
  });
  redirect(`/app/accounts/duplicates?ok=Contacts merged`);
}


/** Inline edits on the deal page: only the fields sent are changed. */
export async function patchOpportunity(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id");
  const set: Record<string, unknown> = { updatedAt: new Date(), lastActivityAt: new Date() };
  const has = (k: string) => fd.has(k);
  if (has("title") && str(fd, "title")) set.title = str(fd, "title");
  if (has("ownerId")) set.ownerId = opt(fd, "ownerId");
  if (has("value")) set.value = decStr(fd, "value");
  if (has("probability")) set.probability = Math.max(0, Math.min(100, intOr(fd, "probability", 0)));
  for (const k of ["nextAction", "nextActionDue", "pitchDeadline", "eventDate", "expectedCloseDate", "primaryContactId"] as const) if (has(k)) set[k] = opt(fd, k);
  await db.update(schema.opportunities).set(set).where(eq(schema.opportunities.id, id));
  revalidatePath(`/app/opportunities/${id}`);
}

export async function closeDeal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id"); const outcome = str(fd, "outcome"); const reason = str(fd, "reason");
  if (!["won", "lost"].includes(outcome)) return;
  if (outcome === "lost" && !reason) redirect(`/app/opportunities/${id}?error=${encodeURIComponent("Pick or write a reason so we learn from it.")}`);
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({ stageKey: outcome, probability: outcome === "won" ? 100 : 0, winLossReason: reason || null, closedAt: new Date(), lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(schema.opportunities.id, id));
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: `Marked ${outcome}${reason ? `: ${reason}` : ""}`, authorId: u.id });
    await audit(tx, u.id, `opportunity.${outcome}`, "opportunity", id, `Deal marked ${outcome}${reason ? ` (${reason})` : ""}`);
  });
  revalidatePath("/app/pipeline");
  redirect(`/app/opportunities/${id}?ok=${encodeURIComponent(outcome === "won" ? "Marked won. Nice work." : "Marked lost. Reason saved.")}`);
}

export async function reopenDeal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const id = str(fd, "id");
  await db.transaction(async (tx) => {
    await tx.update(schema.opportunities).set({ stageKey: "negotiation", probability: 60, closedAt: null, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, id));
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: id, kind: "system", body: "Deal reopened", authorId: u.id });
  });
  redirect(`/app/opportunities/${id}?ok=Reopened`);
}

export async function updateContact(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const id = str(fd, "id");
  await db.update(schema.contacts).set({ name: str(fd, "name"), email: opt(fd, "email")?.toLowerCase() ?? null, phone: opt(fd, "phone"), title: opt(fd, "title"), isDecisionMaker: bool(fd, "isDecisionMaker"), isProcurement: bool(fd, "isProcurement") }).where(eq(schema.contacts.id, id));
  await audit(db, u.id, "contact.updated", "contact", id, "Contact details updated");
  redirect(`/app/contacts/${id}?ok=Saved`);
}
