"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal, requireUser } from "@/lib/auth";
import { assertCan, supplierIdFor, Forbidden } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createInvitation } from "@/lib/invites";
import { str, opt, decStr } from "@/lib/form";
import { putFile } from "@/lib/storage";

/* ---------- Internal ---------- */

export async function inviteSupplier(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "supplier:manage");
  const name = str(fd, "name"); const email = str(fd, "email").toLowerCase(); const contact = str(fd, "contactName");
  if (!name || !email || !contact) redirect("/app/suppliers/new?error=" + encodeURIComponent("Company, contact name and email are all needed."));
  const [existingUser] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (existingUser && existingUser.kind !== "supplier") redirect("/app/suppliers/new?error=" + encodeURIComponent("That email belongs to a non-supplier account."));
  const res = await db.transaction(async (tx) => {
    const [s] = await tx.insert(schema.suppliers).values({ name, email, status: "invited", categories: fd.getAll("categories").map(String) }).returning();
    const inv = await createInvitation(tx, { email, name: contact, kind: "supplier", invitedBy: u.id, supplierId: s.id });
    await audit(tx, u.id, "supplier.invited", "supplier", s.id, `Invited ${name} (${email}) to onboard`);
    return { s, inv };
  });
  redirect(`/app/suppliers/${res.s.id}?invite=${encodeURIComponent(res.inv.url)}`);
}

export async function setSupplierStatus(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "supplier:manage");
  const id = str(fd, "id"); const status = str(fd, "status") as "approved" | "suspended" | "pending";
  if (!["approved", "suspended", "pending"].includes(status)) return;
  await db.transaction(async (tx) => {
    await tx.update(schema.suppliers).set({ status, ...(status === "approved" ? { approvedAt: new Date(), approvedBy: u.id } : {}), updatedAt: new Date() }).where(eq(schema.suppliers.id, id));
    await audit(tx, u.id, `supplier.${status}`, "supplier", id, `Supplier status set to ${status}${str(fd, "note") ? ": " + str(fd, "note") : ""}`);
  });
  revalidatePath(`/app/suppliers/${id}`);
}

export async function updateSupplierInternal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "supplier:manage");
  const id = str(fd, "id");
  await db.update(schema.suppliers).set({ internalNotes: opt(fd, "internalNotes"), performanceScore: opt(fd, "performanceScore"), updatedAt: new Date() }).where(eq(schema.suppliers.id, id));
  revalidatePath(`/app/suppliers/${id}`);
}

/* ---------- Supplier portal: a supplier user can only ever touch their own record ---------- */

async function mySupplier() {
  const u = await requireUser();
  const sid = await supplierIdFor(u);
  if (!sid) throw new Forbidden();
  const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, sid));
  if (!s || s.status === "suspended") throw new Forbidden("This supplier account is suspended.");
  return { u, s };
}

export async function saveSupplierProfile(fd: FormData) {
  const { u, s } = await mySupplier();
  const list = (k: string) => str(fd, k).split(",").map((x) => x.trim()).filter(Boolean);
  await db.update(schema.suppliers).set({
    name: str(fd, "name") || s.name, phone: opt(fd, "phone"), email: opt(fd, "email") ?? s.email, website: opt(fd, "website"),
    categories: fd.getAll("categories").map(String), coverage: list("coverage"), capabilities: opt(fd, "capabilities"),
    tradeLicenceNo: opt(fd, "tradeLicenceNo"), tradeLicenceExpiry: opt(fd, "tradeLicenceExpiry"),
    insuranceProvider: opt(fd, "insuranceProvider"), insuranceExpiry: opt(fd, "insuranceExpiry"),
    references: opt(fd, "references"), portfolioUrl: opt(fd, "portfolioUrl"), updatedAt: new Date(),
  }).where(eq(schema.suppliers.id, s.id));
  await audit(db, u.id, "supplier.profile_updated", "supplier", s.id, "Supplier updated their profile");
  redirect("/supplier?ok=Profile saved");
}

export async function addSupplierRate(fd: FormData) {
  const { s } = await mySupplier();
  if (!str(fd, "description")) redirect("/supplier?error=Describe the rate");
  await db.insert(schema.supplierRates).values({ supplierId: s.id, category: str(fd, "category"), description: str(fd, "description"), unit: str(fd, "unit") || "day", rate: decStr(fd, "rate"), currency: str(fd, "currency") || "AED", validTo: opt(fd, "validTo") });
  redirect("/supplier?ok=Rate added#rates");
}

export async function deleteSupplierRate(fd: FormData) {
  const { s } = await mySupplier();
  await db.delete(schema.supplierRates).where(and(eq(schema.supplierRates.id, str(fd, "id")), eq(schema.supplierRates.supplierId, s.id)));
  redirect("/supplier#rates");
}

export async function uploadSupplierDocument(fd: FormData) {
  const { u, s } = await mySupplier();
  const file = fd.get("file") as File | null;
  if (!file || file.size === 0) redirect("/supplier");
  if (file.size > 10 * 1024 * 1024) redirect("/supplier?error=Files are limited to 10 MB");
  const key = await putFile(file.name, file.type || "application/octet-stream", Buffer.from(await file.arrayBuffer()));
  const kind = str(fd, "docKind");
  await db.insert(schema.files).values({ ownerType: "supplier", ownerId: s.id, name: `${kind ? kind + " - " : ""}${file.name}`, contentType: file.type || "application/octet-stream", size: file.size, storageKey: key, visibility: ["licence", "insurance"].includes(kind) ? "sensitive" : "supplier", uploadedBy: u.id });
  redirect("/supplier?ok=Document uploaded#documents");
}

export async function submitOnboarding() {
  const { u, s } = await mySupplier();
  const missing = [!s.categories.length && "service categories", !s.coverage.length && "coverage areas", !s.tradeLicenceNo && "trade licence number", !s.insuranceExpiry && "insurance expiry"].filter(Boolean);
  if (missing.length) redirect("/supplier?error=" + encodeURIComponent(`Before submitting, add: ${missing.join(", ")}.`));
  await db.update(schema.suppliers).set({ onboardingSubmittedAt: new Date(), status: s.status === "approved" ? "approved" : "pending" }).where(eq(schema.suppliers.id, s.id));
  await audit(db, u.id, "supplier.onboarding_submitted", "supplier", s.id, "Supplier submitted onboarding for review");
  redirect("/supplier?ok=Submitted for review. The Aristotle House procurement team will be in touch.");
}

const UNIT_ALIASES: Record<string, string> = {
  item: "item", each: "item", ea: "item", pc: "item", piece: "item", unit: "item",
  day: "day", daily: "day", "half day": "half_day", half_day: "half_day", "half-day": "half_day",
  hour: "hour", hr: "hour", hourly: "hour", sqm: "sqm", m2: "sqm", "sq m": "sqm", person: "person", pax: "person", head: "person",
  "lump sum": "lump_sum", lump_sum: "lump_sum", lumpsum: "lump_sum", fixed: "lump_sum", package: "lump_sum",
};

/** Paste from Excel or upload a CSV: description, unit, rate, category (optional), valid to (optional). */
export async function addSupplierRatesBulk(fd: FormData) {
  const { u, s } = await mySupplier();
  const { SUPPLIER_CATEGORIES } = await import("@/lib/org");
  const fallbackCat = str(fd, "defaultCategory") || s.categories[0] || SUPPLIER_CATEGORIES[0];
  const currency = str(fd, "currency") || "AED";
  const rows = str(fd, "bulk").split(/\r?\n/).map((l) => l.split(l.includes("\t") ? "\t" : ",").map((c) => c.trim().replace(/^"|"$/g, ""))).filter((c) => c.some(Boolean));
  const out: (typeof schema.supplierRates.$inferInsert)[] = [];
  const skipped: string[] = [];
  for (const c of rows) {
    const [description, unitRaw = "", rateRaw = "", catRaw = "", validRaw = ""] = c;
    const rate = rateRaw.replace(/[^\d.]/g, "");
    if (!description || /^desc/i.test(description)) continue; // header row
    if (!rate || isNaN(Number(rate))) { skipped.push(description); continue; }
    const unit = UNIT_ALIASES[unitRaw.toLowerCase()] ?? "item";
    const category = SUPPLIER_CATEGORIES.find((x) => x.toLowerCase() === catRaw.toLowerCase()) ?? fallbackCat;
    const validTo = /^\d{4}-\d{2}-\d{2}$/.test(validRaw) ? validRaw : null;
    out.push({ supplierId: s.id, category, description, unit, rate, currency, validTo });
  }
  if (!out.length) redirect("/supplier?error=" + encodeURIComponent("Nothing to add. Each line needs a description, unit and price.") + "#rates");
  await db.insert(schema.supplierRates).values(out);
  await audit(db, u.id, "supplier.rates_imported", "supplier", s.id, `Supplier added ${out.length} rates in bulk`);
  redirect("/supplier?ok=" + encodeURIComponent(`${out.length} prices added${skipped.length ? `, ${skipped.length} skipped (no price)` : ""}`) + "#rates");
}

export async function updateSupplierRate(fd: FormData) {
  const { s } = await mySupplier();
  await db.update(schema.supplierRates).set({ description: str(fd, "description"), unit: str(fd, "unit") || "item", rate: decStr(fd, "rate"), category: str(fd, "category"), validTo: opt(fd, "validTo") })
    .where(and(eq(schema.supplierRates.id, str(fd, "id")), eq(schema.supplierRates.supplierId, s.id)));
  redirect("/supplier?ok=Price updated#rates");
}
