"use server";
import { insertNotifications } from "@/lib/email";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { getOrCreateEstimate, loadEstimate, fingerprint, approvalState } from "@/lib/estimates";
import { str, decStr } from "@/lib/form";
import { formatMoney, optionTotals } from "@/lib/money";

const dec = z.string().regex(/^-?\d+(\.\d+)?$/, "Use plain numbers, e.g. 1500 or 12.5");
const Line = z.object({
  id: z.string().uuid().optional().nullable(),
  category: z.string().min(1), description: z.string().min(1, "Every line needs a description"),
  supplierId: z.string().uuid().nullable().optional(), supplierRateId: z.string().uuid().nullable().optional(),
  rateCardItemId: z.string().uuid().nullable().optional(),
  unit: z.string().min(1), quantity: dec, days: dec, unitCost: dec, overtimeCost: dec, markupPct: dec,
  isPassThrough: z.boolean(), isFee: z.boolean(), isTaxable: z.boolean(),
  clientDescription: z.string().nullable().optional(), internalNote: z.string().nullable().optional(),
});
const Payload = z.object({
  revision: z.number().int(), optionId: z.string().uuid(), name: z.string().min(1), summary: z.string().nullable(),
  discountPct: dec, isRecommended: z.boolean(), lines: z.array(Line),
});

export type SaveResult = { ok: true; revision: number } | { ok: false; error: string };

export async function saveOption(json: string): Promise<SaveResult> {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const parsed = Payload.safeParse(JSON.parse(json));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid costing" };
  const p = parsed.data;
  const [opt] = await db.select().from(schema.estimateOptions).where(eq(schema.estimateOptions.id, p.optionId));
  if (!opt) return { ok: false, error: "Option not found" };
  const [est] = await db.select().from(schema.estimates).where(eq(schema.estimates.id, opt.estimateId));
  try {
    const rev = await db.transaction(async (tx) => {
      // optimistic concurrency: two producers editing at once can't silently overwrite each other
      const bumped = await tx.update(schema.estimates).set({ revision: sql`${schema.estimates.revision} + 1`, updatedBy: u.id, updatedAt: new Date() })
        .where(and(eq(schema.estimates.id, est.id), eq(schema.estimates.revision, p.revision))).returning();
      if (!bumped.length) throw new Error("STALE");
      const before = await tx.select().from(schema.estimateLines).where(eq(schema.estimateLines.optionId, opt.id));
      const beforeTotals = optionTotals(before, { discountPct: opt.discountPct, contingencyPct: est.contingencyPct, taxRatePct: est.taxRatePct });
      const keepIds = p.lines.map((l) => l.id).filter(Boolean) as string[];
      const removed = before.filter((b) => !keepIds.includes(b.id));
      if (removed.length) await tx.delete(schema.estimateLines).where(inArray(schema.estimateLines.id, removed.map((r) => r.id)));
      const changes: string[] = removed.map((r) => `removed "${r.description}"`);
      for (const [i, l] of p.lines.entries()) {
        const v = { optionId: opt.id, category: l.category, description: l.description, supplierId: l.supplierId ?? null, supplierRateId: l.supplierRateId ?? null,
          rateCardItemId: l.rateCardItemId ?? null, unit: l.unit, quantity: l.quantity, days: l.days, unitCost: l.unitCost, overtimeCost: l.overtimeCost,
          markupPct: l.markupPct, isPassThrough: l.isPassThrough, isFee: l.isFee, isTaxable: l.isTaxable, clientDescription: l.clientDescription ?? null,
          internalNote: l.internalNote ?? null, sort: i };
        const prev = l.id ? before.find((b) => b.id === l.id) : undefined;
        if (prev) {
          const diff = (["quantity", "days", "unitCost", "markupPct", "description", "supplierId"] as const).filter((k) => String(prev[k] ?? "") !== String(v[k] ?? "") && !(Number(prev[k]) === Number(v[k]) && k !== "description" && k !== "supplierId"));
          if (diff.length) changes.push(`changed "${l.description}" (${diff.join(", ")})`);
          await tx.update(schema.estimateLines).set(v).where(eq(schema.estimateLines.id, prev.id));
        } else {
          await tx.insert(schema.estimateLines).values(v);
          changes.push(`added "${l.description}"`);
        }
      }
      if (opt.name !== p.name || opt.discountPct !== p.discountPct || opt.summary !== p.summary) changes.push("option details");
      await tx.update(schema.estimateOptions).set({ name: p.name, summary: p.summary, discountPct: p.discountPct, isRecommended: p.isRecommended }).where(eq(schema.estimateOptions.id, opt.id));
      if (p.isRecommended) await tx.update(schema.estimateOptions).set({ isRecommended: false }).where(and(eq(schema.estimateOptions.estimateId, est.id), sql`${schema.estimateOptions.id} <> ${opt.id}`));
      const afterTotals = optionTotals(p.lines, { discountPct: p.discountPct, contingencyPct: est.contingencyPct, taxRatePct: est.taxRatePct });
      const summary = `Option ${opt.key}: ${changes.length ? changes.slice(0, 6).join("; ") + (changes.length > 6 ? ` and ${changes.length - 6} more` : "") : "no line changes"}. Sell ${formatMoney(beforeTotals.sell)} → ${formatMoney(afterTotals.sell)}, margin ${beforeTotals.marginPct}% → ${afterTotals.marginPct}%`;
      await tx.insert(schema.estimateChanges).values({ estimateId: est.id, userId: u.id, summary, detail: { before: beforeTotals, after: afterTotals, changes } });
      await audit(tx, u.id, "estimate.updated", "estimate", est.id, summary);
      // keep the deal value in step with the recommended option
      if (p.isRecommended || opt.isRecommended) await tx.update(schema.opportunities).set({ value: afterTotals.sell, forecastMarginPct: afterTotals.marginPct, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, est.opportunityId));
      return bumped[0].revision;
    });
    revalidatePath(`/app/opportunities/${est.opportunityId}/costing`);
    return { ok: true, revision: rev };
  } catch (e) {
    if ((e as Error).message === "STALE") return { ok: false, error: "Someone else saved this costing while you were editing. Reload to see their changes, then reapply yours." };
    throw e;
  }
}

export async function addOption(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const oppId = str(fd, "opportunityId");
  const est = await getOrCreateEstimate(oppId);
  const copyFrom = str(fd, "copyFrom");
  await db.transaction(async (tx) => {
    const existing = await tx.select().from(schema.estimateOptions).where(eq(schema.estimateOptions.estimateId, est.id));
    const key = String.fromCharCode(65 + existing.length);
    const [o] = await tx.insert(schema.estimateOptions).values({ estimateId: est.id, key, name: `Option ${key}`, sort: existing.length }).returning();
    if (copyFrom) {
      const src = await tx.select().from(schema.estimateLines).where(eq(schema.estimateLines.optionId, copyFrom));
      if (src.length) await tx.insert(schema.estimateLines).values(src.map(({ id: _id, optionId: _o, ...rest }) => ({ ...rest, optionId: o.id })));
    }
    await tx.update(schema.estimates).set({ revision: sql`${schema.estimates.revision} + 1` }).where(eq(schema.estimates.id, est.id));
    await tx.insert(schema.estimateChanges).values({ estimateId: est.id, userId: u.id, summary: `Added Option ${key}${copyFrom ? " (copied)" : ""}` });
  });
  redirect(`/app/opportunities/${oppId}/costing`);
}

export async function applyBudgetTemplate(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const oppId = str(fd, "opportunityId"); const optionId = str(fd, "optionId");
  const [tpl] = await db.select().from(schema.budgetTemplates).where(eq(schema.budgetTemplates.id, str(fd, "templateId")));
  const est = await getOrCreateEstimate(oppId);
  if (!tpl) redirect(`/app/opportunities/${oppId}/costing`);
  await db.transaction(async (tx) => {
    const n = (await tx.select().from(schema.estimateLines).where(eq(schema.estimateLines.optionId, optionId))).length;
    await tx.insert(schema.estimateLines).values(tpl.lines.map((l, i) => ({ optionId, category: l.category, description: l.description, unit: l.unit, quantity: l.quantity, days: l.days, unitCost: l.unitCost, markupPct: l.markupPct, isPassThrough: !!l.isPassThrough, isFee: !!l.isFee, sort: n + i })));
    await tx.update(schema.estimates).set({ revision: sql`${schema.estimates.revision} + 1` }).where(eq(schema.estimates.id, est.id));
    await tx.insert(schema.estimateChanges).values({ estimateId: est.id, userId: u.id, summary: `Applied budget template "${tpl.name}" (${tpl.lines.length} lines)` });
  });
  redirect(`/app/opportunities/${oppId}/costing?option=${optionId}`);
}

export async function updateEstimateSettings(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const oppId = str(fd, "opportunityId");
  const est = await getOrCreateEstimate(oppId);
  await db.update(schema.estimates).set({ taxRatePct: decStr(fd, "taxRatePct", est.taxRatePct), contingencyPct: decStr(fd, "contingencyPct", est.contingencyPct), revision: sql`${schema.estimates.revision} + 1` }).where(eq(schema.estimates.id, est.id));
  await db.insert(schema.estimateChanges).values({ estimateId: est.id, userId: u.id, summary: `Tax ${decStr(fd, "taxRatePct")}%, contingency ${decStr(fd, "contingencyPct")}%` });
  redirect(`/app/opportunities/${oppId}/costing`);
}

export async function requestApproval(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:edit");
  const oppId = str(fd, "opportunityId"); const optionId = str(fd, "optionId");
  const { options } = await loadEstimate(oppId);
  const o = options.find((x) => x.id === optionId);
  if (!o) redirect(`/app/opportunities/${oppId}/costing`);
  const st = await approvalState(o);
  if (!st.needed || st.approved || st.pending) redirect(`/app/opportunities/${oppId}/costing`);
  await db.transaction(async (tx) => {
    const [r] = await tx.insert(schema.approvalRequests).values({ kind: st.reasons[0].startsWith("margin") ? "low_margin" : "discount", entityType: "estimate_option", entityId: o.id, fingerprint: fingerprint(o), reason: `Option ${o.key}: ${st.reasons.join("; ")}. Sell ${formatMoney(o.totals.sell)}, GP ${formatMoney(o.totals.grossProfit)}.${str(fd, "note") ? " " + str(fd, "note") : ""}`, requestedBy: u.id }).returning();
    const approvers = (await tx.select().from(schema.users)).filter((x) => x.kind === "internal" && (x.role === "admin" || x.role === "finance"));
    if (approvers.length) await insertNotifications(tx, approvers.map((a) => ({ userId: a.id, title: "Margin approval needed", body: r.reason, href: `/app/opportunities/${oppId}/costing` })));
    await audit(tx, u.id, "approval.requested", "estimate_option", o.id, r.reason);
  });
  redirect(`/app/opportunities/${oppId}/costing?ok=Approval requested`);
}

export async function decideApproval(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "costing:approve");
  const id = str(fd, "requestId"); const decision = str(fd, "decision");
  if (!["approved", "rejected"].includes(decision)) return;
  const [r] = await db.select().from(schema.approvalRequests).where(eq(schema.approvalRequests.id, id));
  if (!r || r.status !== "pending") redirect(str(fd, "back") || "/app/finance");
  await db.transaction(async (tx) => {
    await tx.update(schema.approvalRequests).set({ status: decision, decidedBy: u.id, decidedAt: new Date(), note: str(fd, "note") || null }).where(eq(schema.approvalRequests.id, id));
    if (r.requestedBy) await insertNotifications(tx, { userId: r.requestedBy, title: `Margin approval ${decision}`, body: r.reason });
    await audit(tx, u.id, `approval.${decision}`, r.entityType, r.entityId, `${decision}: ${r.reason}`);
  });
  redirect(str(fd, "back") || "/app/finance");
}
