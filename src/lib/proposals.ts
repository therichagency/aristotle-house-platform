import "server-only";
import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadEstimate } from "./estimates";
import { getOrg } from "./org";
import { lineTotals, toMoney } from "./money";
import type { ClientProposalSnapshot, Layout, SnapshotOption } from "./proposal-types";

/** Build the client-safe snapshot. Used for the live preview and, frozen, for every issued version. */
export async function buildSnapshot(proposalId: string, opts: { optionKeys?: string[]; version: number; issuedAt?: Date; recipientContactIds?: string[] }): Promise<ClientProposalSnapshot> {
  const org = await getOrg();
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, proposalId));
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, p.opportunityId));
  const [acc] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, o.accountId));
  const brand = o.brandId ? (await db.select().from(schema.brands).where(eq(schema.brands.id, o.brandId)))[0] : null;
  const [author] = p.createdBy ? await db.select().from(schema.users).where(eq(schema.users.id, p.createdBy)) : [];
  const sections = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.proposalId, proposalId)).orderBy(asc(schema.proposalSections.sort));
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, acc.id));
  const recipientNames = (opts.recipientContactIds ?? []).map((id) => contacts.find((c) => c.id === id)?.name).filter(Boolean) as string[];
  const { estimate, options } = await loadEstimate(o.id);
  const supplierNames = (await db.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers));

  const chosen = options.filter((x) => !opts.optionKeys || opts.optionKeys.includes(x.key));
  const snapOptions: SnapshotOption[] = chosen.map((x) => {
    const groups = x.totals.byCategory.map((g) => ({ category: g.category, amount: g.sell }));
    if (Number(x.totals.contingency) > 0) groups.push({ category: "Contingency", amount: x.totals.contingency });
    const items = x.lines.map((l) => {
      let description = l.clientDescription || l.description;
      // never show a supplier's name to the client
      for (const s of supplierNames) description = description.replace(new RegExp(`\\s*\\(${s.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`, "g"), "");
      return { category: l.category, description, quantity: String(Number(l.quantity)), unit: l.unit, days: String(Number(l.days)), amount: toMoney(lineTotals(l).sell) };
    });
    if (Number(x.totals.contingency) > 0) items.push({ category: "Contingency", description: "Production contingency", quantity: "1", unit: "lump_sum", days: "1", amount: x.totals.contingency });
    return { key: x.key, name: x.name, summary: x.summary, recommended: x.isRecommended, sellExTax: x.totals.sell, discount: x.totals.discount, tax: x.totals.tax, total: x.totals.total, groups, items };
  });

  return {
    schema: 1,
    ref: p.ref,
    version: opts.version,
    issuedAt: (opts.issuedAt ?? new Date()).toISOString(),
    validUntil: p.validUntil,
    title: p.title,
    subtitle: p.subtitle,
    theme: p.theme === "bone" ? "bone" : "ink",
    hero: p.heroImageFileId ?? "lib:heat-bust-profile",
    client: { name: acc.name, brand: brand?.name ?? null, contactNames: recipientNames },
    preparedBy: { name: author?.name ?? org.settings.brand.name, title: author?.title ?? null, email: author?.email ?? "" },
    sections: sections.filter((s) => !s.isHidden).map((s) => ({ layout: s.layout as Layout, kicker: s.kicker, heading: s.heading, body: s.body, items: s.items ?? [], images: s.imageFileIds })),
    pricing: { display: p.pricingDisplay as "single", currency: estimate.currency, taxName: org.settings.taxName, taxRatePct: estimate.taxRatePct, options: snapOptions },
    paymentTerms: p.paymentTerms,
    assumptions: p.assumptions,
    brand: { name: org.settings.brand.name, footer: org.settings.brand.proposalFooter },
  };
}

/* ----- Signed, short-lived tokens so headless Chrome can render a version for PDF export ----- */

const secret = () => process.env.RENDER_SECRET ?? "dev-only-render-secret";

export function signRenderToken(versionId: string, ttlSeconds = 120) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const mac = crypto.createHmac("sha256", secret()).update(`${versionId}.${exp}`).digest("base64url");
  return `${exp}.${mac}`;
}

export function verifyRenderToken(versionId: string, token: string | undefined) {
  if (!token) return false;
  const [expStr, mac] = token.split(".");
  const exp = Number(expStr);
  if (!exp || exp < Date.now() / 1000) return false;
  const expected = crypto.createHmac("sha256", secret()).update(`${versionId}.${exp}`).digest("base64url");
  return mac.length === expected.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}
