import "server-only";
import crypto from "node:crypto";
import { asc, eq, inArray, and } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { optionTotals, D } from "./money";
import { getOrg } from "./org";

export async function getOrCreateEstimate(opportunityId: string, tx: Tx | typeof db = db) {
  const [e] = await tx.select().from(schema.estimates).where(eq(schema.estimates.opportunityId, opportunityId));
  if (e) return e;
  const org = await getOrg();
  const [created] = await tx.insert(schema.estimates).values({ opportunityId, currency: org.settings.currency, taxRatePct: org.settings.taxRatePct })
    .onConflictDoNothing().returning();
  if (!created) return (await tx.select().from(schema.estimates).where(eq(schema.estimates.opportunityId, opportunityId)))[0];
  await tx.insert(schema.estimateOptions).values({ estimateId: created.id, key: "A", name: "Option A", sort: 0, isRecommended: true });
  return created;
}

export type LoadedOption = typeof schema.estimateOptions.$inferSelect & {
  lines: (typeof schema.estimateLines.$inferSelect)[];
  totals: ReturnType<typeof optionTotals>;
};

export async function loadEstimate(opportunityId: string) {
  const est = await getOrCreateEstimate(opportunityId);
  const options = await db.select().from(schema.estimateOptions).where(eq(schema.estimateOptions.estimateId, est.id)).orderBy(asc(schema.estimateOptions.sort));
  const lines = options.length ? await db.select().from(schema.estimateLines).where(inArray(schema.estimateLines.optionId, options.map((o) => o.id))).orderBy(asc(schema.estimateLines.sort)) : [];
  const loaded: LoadedOption[] = options.map((o) => {
    const ls = lines.filter((l) => l.optionId === o.id);
    return { ...o, lines: ls, totals: optionTotals(ls, { discountPct: o.discountPct, contingencyPct: est.contingencyPct, taxRatePct: est.taxRatePct }) };
  });
  return { estimate: est, options: loaded };
}

/** A stable fingerprint of the commercial numbers. An approval only counts while the numbers match it. */
export function fingerprint(o: LoadedOption) {
  const t = o.totals;
  return crypto.createHash("sha256").update([o.id, t.cost, t.sell, t.discount, t.tax].join("|")).digest("hex").slice(0, 32);
}

export async function approvalState(o: LoadedOption) {
  const org = await getOrg();
  const reasons: string[] = [];
  if (D(o.totals.marginPct).lt(D(org.settings.lowMarginPct)) && D(o.totals.sell).gt(0)) reasons.push(`margin ${o.totals.marginPct}% is below ${org.settings.lowMarginPct}%`);
  if (D(o.discountPct).gt(D(org.settings.maxDiscountPct))) reasons.push(`discount ${o.discountPct}% is above ${org.settings.maxDiscountPct}%`);
  if (!reasons.length) return { needed: false as const, reasons, approved: true, pending: false, request: null };
  const fp = fingerprint(o);
  const reqs = await db.select().from(schema.approvalRequests).where(and(eq(schema.approvalRequests.entityType, "estimate_option"), eq(schema.approvalRequests.entityId, o.id)));
  const match = reqs.filter((r) => r.fingerprint === fp);
  const approved = match.find((r) => r.status === "approved");
  const pending = match.find((r) => r.status === "pending");
  return { needed: true as const, reasons, approved: !!approved, pending: !!pending, request: approved ?? pending ?? match.at(-1) ?? null };
}
