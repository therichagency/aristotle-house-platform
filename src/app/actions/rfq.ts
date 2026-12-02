"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { RfqItem, RfqResponseLine } from "@/db/schema";
import { requireInternal, requireUser } from "@/lib/auth";
import { assertCan, supplierIdFor, Forbidden } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/counters";
import { insertNotifications } from "@/lib/email";
import { str, opt } from "@/lib/form";
import { D } from "@/lib/money";

const num = (v: unknown, f = "0") => { const s = String(v ?? "").replace(/,/g, "").trim(); return s && !isNaN(Number(s)) ? s : f; };

/** Producer sends the same request to one or more approved suppliers. Each supplier gets their own private request. */
export async function createQuoteRequests(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const opportunityId = str(fd, "opportunityId");
  const back = `/app/opportunities/${opportunityId}/costing`;
  const supplierIds = fd.getAll("supplierIds").map(String).filter(Boolean);
  const title = str(fd, "title");
  let items: RfqItem[] = [];
  try { items = (JSON.parse(str(fd, "items") || "[]") as RfqItem[]).filter((i) => i.description?.trim()).map((i) => ({ description: i.description.trim(), unit: i.unit || "item", quantity: num(i.quantity, "1"), days: num(i.days, "1"), notes: i.notes?.trim() || undefined })); } catch { /* handled below */ }
  if (!supplierIds.length || !title || !items.length) redirect(`${back}?error=${encodeURIComponent("Pick at least one supplier, give the request a title and list at least one item.")}#quotes`);
  const sups = await db.select().from(schema.suppliers).where(and(inArray(schema.suppliers.id, supplierIds), eq(schema.suppliers.status, "approved")));
  const [opp] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, opportunityId));
  if (!opp) redirect("/app/pipeline");
  await db.transaction(async (tx) => {
    for (const s of sups) {
      const ref = await nextNumber(tx, "rfq", "AH-RFQ-");
      const [r] = await tx.insert(schema.quoteRequests).values({ ref, opportunityId, supplierId: s.id, title, brief: opt(fd, "brief"), category: opt(fd, "category"), items, dueDate: opt(fd, "dueDate"), createdBy: u.id }).returning();
      const users = await tx.select().from(schema.supplierUsers).where(eq(schema.supplierUsers.supplierId, s.id));
      await insertNotifications(tx, users.map((x) => ({ userId: x.userId, title: `Quote request ${ref}: ${title}`, body: `Aristotle House would like your price for ${items.length} item${items.length > 1 ? "s" : ""}${r.dueDate ? `, by ${r.dueDate}` : ""}.`, href: `/supplier#rfq-${r.id}` })));
      await audit(tx, u.id, "rfq.sent", "quote_request", r.id, `Quote request ${ref} sent to ${s.name}`);
    }
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: opportunityId, kind: "system", body: `Quote request "${title}" sent to ${sups.map((s) => s.name).join(", ")}`, authorId: u.id });
  });
  redirect(`${back}?ok=${encodeURIComponent(`Quote request sent to ${sups.length} supplier${sups.length > 1 ? "s" : ""}`)}#quotes`);
}

export async function setQuoteRequestStatus(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const id = str(fd, "id"); const status = str(fd, "status");
  if (!["accepted", "closed", "sent"].includes(status)) return;
  const [r] = await db.select().from(schema.quoteRequests).where(eq(schema.quoteRequests.id, id));
  if (!r) return;
  await db.transaction(async (tx) => {
    await tx.update(schema.quoteRequests).set({ status }).where(eq(schema.quoteRequests.id, id));
    if (status === "accepted") {
      const users = await tx.select().from(schema.supplierUsers).where(eq(schema.supplierUsers.supplierId, r.supplierId));
      await insertNotifications(tx, users.map((x) => ({ userId: x.userId, title: `Your quote ${r.ref} was selected`, body: `${r.title}. A producer will be in touch to confirm dates and a purchase order.`, href: `/supplier#rfq-${r.id}` })));
    }
    await audit(tx, u.id, `rfq.${status}`, "quote_request", id, `Quote request ${r.ref} marked ${status}`);
  });
  revalidatePath(`/app/opportunities/${r.opportunityId}/costing`);
}

/* ---------- Supplier side ---------- */

async function myRequest(id: string) {
  const u = await requireUser();
  const sid = await supplierIdFor(u);
  if (!sid) throw new Forbidden();
  const [r] = await db.select().from(schema.quoteRequests).where(and(eq(schema.quoteRequests.id, id), eq(schema.quoteRequests.supplierId, sid)));
  if (!r) throw new Forbidden();
  return { u, r };
}

export async function respondToQuote(fd: FormData) {
  const { u, r } = await myRequest(str(fd, "requestId"));
  if (["accepted", "closed"].includes(r.status)) redirect(`/supplier?error=${encodeURIComponent("This request is closed.")}#rfq-${r.id}`);
  let lines: RfqResponseLine[] = [];
  try { lines = (JSON.parse(str(fd, "lines") || "[]") as RfqResponseLine[]).filter((l) => l.description?.trim()).map((l) => ({ description: l.description.trim(), unit: l.unit || "item", quantity: num(l.quantity, "1"), days: num(l.days, "1"), unitPrice: num(l.unitPrice) })); } catch { /* handled below */ }
  if (!lines.length || lines.every((l) => Number(l.unitPrice) === 0)) redirect(`/supplier?error=${encodeURIComponent("Add a price to at least one line.")}#rfq-${r.id}`);
  const total = lines.reduce((a, l) => a.add(D(l.unitPrice).mul(l.quantity).mul(l.days)), D(0)).toDecimalPlaces(2).toFixed(2);
  const lead = parseInt(str(fd, "leadTimeDays"), 10);
  await db.transaction(async (tx) => {
    await tx.insert(schema.quoteResponses).values({ requestId: r.id, lines, currency: str(fd, "currency") || "AED", total, validUntil: opt(fd, "validUntil"), leadTimeDays: Number.isFinite(lead) ? lead : null, notes: opt(fd, "notes"), submittedBy: u.id });
    await tx.update(schema.quoteRequests).set({ status: "quoted" }).where(eq(schema.quoteRequests.id, r.id));
    const [s] = await tx.select().from(schema.suppliers).where(eq(schema.suppliers.id, r.supplierId));
    const [o] = await tx.select().from(schema.opportunities).where(eq(schema.opportunities.id, r.opportunityId));
    await insertNotifications(tx, [r.createdBy, o?.ownerId].filter((x): x is string => !!x).filter((v, i, a) => a.indexOf(v) === i).map((userId) => ({ userId, title: `Quote in from ${s.name}: ${r.title}`, body: `${str(fd, "currency") || "AED"} ${Number(total).toLocaleString("en-GB")} for ${lines.length} line${lines.length > 1 ? "s" : ""}.`, href: `/app/opportunities/${r.opportunityId}/costing#quotes` })));
    await audit(tx, u.id, "rfq.quoted", "quote_request", r.id, `${s.name} quoted ${total} on ${r.ref}`);
  });
  redirect(`/supplier?ok=${encodeURIComponent(`Quote sent for ${r.ref}. You can revise it until it's closed.`)}#rfq-${r.id}`);
}

export async function declineQuote(fd: FormData) {
  const { u, r } = await myRequest(str(fd, "requestId"));
  await db.transaction(async (tx) => {
    await tx.update(schema.quoteRequests).set({ status: "declined" }).where(eq(schema.quoteRequests.id, r.id));
    if (r.createdBy) await insertNotifications(tx, { userId: r.createdBy, title: `Declined: ${r.ref} ${r.title}`, body: str(fd, "reason") || "The supplier can't quote on this one.", href: `/app/opportunities/${r.opportunityId}/costing#quotes` });
    await audit(tx, u.id, "rfq.declined", "quote_request", r.id, `Supplier declined ${r.ref}`);
  });
  redirect(`/supplier?ok=${encodeURIComponent("Thanks for letting us know.")}`);
}
