"use server";
import { insertNotifications } from "@/lib/email";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, asc, eq, inArray, max, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal, requireUser } from "@/lib/auth";
import { assertCan, clientRecipientFor } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/counters";
import { buildSnapshot } from "@/lib/proposals";
import { loadEstimate, approvalState } from "@/lib/estimates";
import { getOrg } from "@/lib/org";
import { str, opt } from "@/lib/form";
import { lineTotals } from "@/lib/money";
import { putFile } from "@/lib/storage";
import { LAYOUTS, type Layout } from "@/lib/proposal-types";

const base = (oppId: string) => `/app/opportunities/${oppId}/proposal`;

async function proposalFor(id: string) {
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, id));
  if (!p) throw new Error("Proposal not found");
  return p;
}

export async function createProposal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const oppId = str(fd, "opportunityId");
  const [tpl] = await db.select().from(schema.proposalTemplates).where(eq(schema.proposalTemplates.id, str(fd, "templateId")));
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, oppId));
  const [brief] = await db.select().from(schema.briefs).where(eq(schema.briefs.opportunityId, oppId));
  const concepts = await db.select().from(schema.creativeConcepts).where(eq(schema.creativeConcepts.opportunityId, oppId)).orderBy(asc(schema.creativeConcepts.createdAt));
  const org = await getOrg();
  const existing = await db.select().from(schema.proposals).where(eq(schema.proposals.opportunityId, oppId));
  if (existing.length) redirect(base(oppId));
  await db.transaction(async (tx) => {
    const ref = await nextNumber(tx, "proposal", org.settings.numbering.proposal);
    const [p] = await tx.insert(schema.proposals).values({
      ref, opportunityId: oppId, templateId: tpl?.id, title: o.title, subtitle: brief?.objectives?.split("\n")[0]?.slice(0, 140) ?? null,
      theme: tpl?.theme ?? "ink", pricingDisplay: "grouped", createdBy: u.id,
      validUntil: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
      paymentTerms: "- 50% on approval, to secure suppliers, venue and crew\n- 40% fourteen days before load-in\n- 10% on delivery of the post-event report\n\nInvoices are payable within 14 days. Prices exclude VAT unless stated.",
      assumptions: "- Venue hire, permits and power supply are as described in the brief\n- One round of creative revisions is included at each stage\n- Client-supplied assets arrive by the artwork deadline in the timeline\n- Changes to scope after sign-off are handled through a change order",
    }).onConflictDoNothing().returning();
    if (!p) return;
    const fill = (layout: string, body?: string) => {
      if (!brief) return body ?? null;
      if (layout === "brief") return brief.objectives ?? body ?? null;
      if (layout === "big_idea" && concepts[0]) return concepts[0].summary ?? body ?? null;
      return body ?? null;
    };
    const items = (layout: string) => {
      if (layout === "brief" && brief) return [["Audience", brief.audience], ["Format", brief.eventFormat], ["Dates and venues", [brief.dates, brief.venues].filter(Boolean).join(" · ")], ["Success measures", brief.successMeasures]].filter(([, v]) => v).map(([title, text]) => ({ title: title!, text: text! }));
      if (layout === "deliverables" && brief?.deliverables) return brief.deliverables.split(/\n|;/).map((x) => x.replace(/^[-•]\s*/, "").trim()).filter(Boolean).slice(0, 8).map((t) => ({ title: t }));
      return null;
    };
    const defaults = tpl?.defaultSections ?? [{ layout: "cover", heading: "" }, { layout: "big_idea", heading: "The big idea" }, { layout: "investment", heading: "Investment" }];
    await tx.insert(schema.proposalSections).values(defaults.map((d, i) => ({
      proposalId: p.id, layout: d.layout, heading: d.layout === "big_idea" && concepts[0] ? concepts[0].title : d.heading, kicker: d.kicker ?? LAYOUTS[d.layout as Layout] ?? null,
      body: fill(d.layout, d.body), items: items(d.layout) ?? d.items ?? [], sort: i,
      imageFileIds: d.layout === "cover" ? ["lib:heat-bust-profile"] : d.layout === "big_idea" ? ["lib:heat-portrait"] : d.layout === "moodboard" ? ["lib:heat-crowd", "lib:isotherm-violet", "lib:heat-hands-bone", "lib:photo-pavilion", "lib:field-glow"] : d.layout === "renders" ? ["lib:photo-pavilion", "lib:heat-gallery"] : d.layout === "closing" ? ["lib:dusk"] : [],
    })));
    await tx.update(schema.opportunities).set({ stageKey: o.stageKey === "costing" || o.stageKey === "briefed" ? "costing" : o.stageKey }).where(eq(schema.opportunities.id, oppId));
    await audit(tx, u.id, "proposal.created", "proposal", p.id, `Started proposal ${ref} from template ${tpl?.name ?? "default"}`);
  });
  redirect(base(oppId));
}

export async function updateProposal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const p = await proposalFor(str(fd, "proposalId"));
  await db.update(schema.proposals).set({
    title: str(fd, "title") || p.title, subtitle: opt(fd, "subtitle"), theme: str(fd, "theme") === "bone" ? "bone" : "ink",
    pricingDisplay: ["single", "grouped", "itemised"].includes(str(fd, "pricingDisplay")) ? str(fd, "pricingDisplay") : p.pricingDisplay,
    validUntil: opt(fd, "validUntil"), paymentTerms: opt(fd, "paymentTerms"), assumptions: opt(fd, "assumptions"),
    heroImageFileId: opt(fd, "hero"), updatedAt: new Date(),
  }).where(eq(schema.proposals.id, p.id));
  redirect(base(p.opportunityId) + "?ok=Saved");
}

export async function addSection(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const p = await proposalFor(str(fd, "proposalId"));
  const layout = str(fd, "layout") as Layout;
  if (!(layout in LAYOUTS)) return;
  const [{ m }] = await db.select({ m: max(schema.proposalSections.sort) }).from(schema.proposalSections).where(eq(schema.proposalSections.proposalId, p.id));
  const [s] = await db.insert(schema.proposalSections).values({ proposalId: p.id, layout, heading: LAYOUTS[layout], kicker: LAYOUTS[layout], sort: (m ?? 0) + 1, items: [], imageFileIds: layout === "moodboard" ? ["lib:heat-crowd", "lib:isotherm-pink", "lib:heat-portrait"] : [] }).returning();
  redirect(`${base(p.opportunityId)}?edit=${s.id}#s-${s.id}`);
}

export async function updateSection(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const id = str(fd, "sectionId");
  const [s] = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.id, id));
  const p = await proposalFor(s.proposalId);
  // items arrive as "Title | text | yyyy-mm-dd" lines so the editor stays a plain textarea
  const items = str(fd, "items").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [title, text, date] = l.split("|").map((x) => x?.trim());
    return { title, ...(text ? { text } : {}), ...(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date } : {}) };
  });
  const images = fd.getAll("images").map(String).filter(Boolean);
  const file = fd.get("upload") as File | null;
  if (file && file.size > 0) {
    if (!file.type.startsWith("image/")) redirect(`${base(p.opportunityId)}?edit=${id}&error=` + encodeURIComponent("Upload an image file (JPG, PNG or WebP)."));
    if (file.size > 8 * 1024 * 1024) redirect(`${base(p.opportunityId)}?edit=${id}&error=` + encodeURIComponent("Images are limited to 8 MB."));
    const key = await putFile(file.name, file.type, Buffer.from(await file.arrayBuffer()));
    const [f] = await db.insert(schema.files).values({ ownerType: "proposal", ownerId: p.id, name: file.name, contentType: file.type, size: file.size, storageKey: key, visibility: "client", uploadedBy: u.id }).returning();
    images.push(f.id);
  }
  await db.update(schema.proposalSections).set({ heading: str(fd, "heading"), kicker: opt(fd, "kicker"), body: opt(fd, "body"), items, imageFileIds: images, isHidden: fd.get("isHidden") === "on" })
    .where(eq(schema.proposalSections.id, id));
  await db.update(schema.proposals).set({ updatedAt: new Date() }).where(eq(schema.proposals.id, p.id));
  redirect(`${base(p.opportunityId)}?ok=Section saved#s-${id}`);
}

export async function moveSection(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const id = str(fd, "sectionId"); const dir = str(fd, "dir");
  const [s] = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.id, id));
  const all = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.proposalId, s.proposalId)).orderBy(asc(schema.proposalSections.sort));
  const i = all.findIndex((x) => x.id === id); const j = dir === "up" ? i - 1 : i + 1;
  if (j >= 0 && j < all.length) {
    [all[i], all[j]] = [all[j], all[i]];
    await db.transaction(async (tx) => { for (const [k, x] of all.entries()) await tx.update(schema.proposalSections).set({ sort: k }).where(eq(schema.proposalSections.id, x.id)); });
  }
  const p = await proposalFor(s.proposalId);
  redirect(`${base(p.opportunityId)}#s-${id}`);
}

export async function deleteSection(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:edit");
  const [s] = await db.select().from(schema.proposalSections).where(eq(schema.proposalSections.id, str(fd, "sectionId")));
  if (!s) return;
  await db.delete(schema.proposalSections).where(eq(schema.proposalSections.id, s.id));
  const p = await proposalFor(s.proposalId);
  redirect(base(p.opportunityId));
}

/**
 * Issue a version: freeze the client-safe snapshot, grant named recipients, supersede earlier versions.
 * Safe to retry: the idempotency key from the form is unique on proposal_versions.
 */
export async function issueProposal(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "proposal:issue");
  const p = await proposalFor(str(fd, "proposalId"));
  const key = str(fd, "idempotencyKey");
  const back = base(p.opportunityId);
  if (key) {
    const [dupe] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.idempotencyKey, key));
    if (dupe) redirect(`${back}?ok=Version ${dupe.number} already issued`);
  }
  const optionKeys = fd.getAll("optionKeys").map(String);
  const recipients = fd.getAll("recipientIds").map(String);
  if (!optionKeys.length) redirect(`${back}?error=` + encodeURIComponent("Choose at least one option to include."));
  if (!recipients.length) redirect(`${back}?error=` + encodeURIComponent("Choose at least one client recipient."));
  const contacts = await db.select().from(schema.contacts).where(inArray(schema.contacts.id, recipients));
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, p.opportunityId));
  if (contacts.some((c) => c.accountId !== o.accountId)) redirect(`${back}?error=` + encodeURIComponent("Recipients must be contacts at the client account."));
  const { options } = await loadEstimate(p.opportunityId);
  for (const ok of optionKeys) {
    const opt = options.find((x) => x.key === ok);
    if (!opt || !opt.lines.length) redirect(`${back}?error=` + encodeURIComponent(`Option ${ok} has no costed lines yet.`));
    const st = await approvalState(opt);
    if (st.needed && !st.approved) redirect(`${back}?error=` + encodeURIComponent(`Option ${ok} needs commercial approval before it can be issued: ${st.reasons.join("; ")}.`));
  }
  const approvers = new Set(fd.getAll("approverIds").map(String));
  const { versionId, number } = await db.transaction(async (tx) => {
    const [{ m }] = await tx.select({ m: max(schema.proposalVersions.number) }).from(schema.proposalVersions).where(eq(schema.proposalVersions.proposalId, p.id));
    const number = (m ?? 0) + 1;
    const [est] = await tx.select().from(schema.estimates).where(eq(schema.estimates.opportunityId, p.opportunityId));
    const snapshot = await buildSnapshot(p.id, { optionKeys, version: number, recipientContactIds: recipients });
    const internalSnapshot = { options: options.filter((x) => optionKeys.includes(x.key)).map((x) => ({ key: x.key, name: x.name, totals: x.totals,
      lines: x.lines.map((l) => { const t = lineTotals(l); return { category: l.category, description: l.description, supplierId: l.supplierId, cost: t.cost.toFixed(2), sell: t.sell.toFixed(2), isPassThrough: l.isPassThrough, isFee: l.isFee }; })
        .concat(Number(x.totals.contingency) > 0 ? [{ category: "Contingency", description: "Production contingency", supplierId: null, cost: x.totals.contingency, sell: x.totals.contingency, isPassThrough: false, isFee: false }] : []) })) };
    const [v] = await tx.insert(schema.proposalVersions).values({ proposalId: p.id, number, snapshot, internalSnapshot, estimateRevision: est.revision, issuedBy: u.id, idempotencyKey: key || null }).returning();
    await tx.update(schema.proposalVersions).set({ status: "superseded", supersededAt: new Date() })
      .where(and(eq(schema.proposalVersions.proposalId, p.id), ne(schema.proposalVersions.id, v.id), inArray(schema.proposalVersions.status, ["issued", "revision_requested"])));
    await tx.insert(schema.proposalRecipients).values(recipients.map((cid) => ({ versionId: v.id, contactId: cid, canApprove: approvers.size ? approvers.has(cid) : true })));
    await tx.update(schema.proposals).set({ status: "issued", currentVersionId: v.id, updatedAt: new Date() }).where(eq(schema.proposals.id, p.id));
    await tx.update(schema.opportunities).set({ stageKey: "proposal_sent", probability: 60, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, p.opportunityId));
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: p.opportunityId, kind: "system", body: `Proposal ${p.ref} version ${number} issued to ${contacts.map((c) => c.name).join(", ")}`, authorId: u.id });
    const linked = contacts.filter((c) => c.userId);
    if (linked.length) await insertNotifications(tx, linked.map((c) => ({ userId: c.userId!, title: `New proposal: ${p.title}`, body: `Version ${number} is ready for your review.`, href: `/client/proposals/${v.id}` })));
    await audit(tx, u.id, "proposal.issued", "proposal_version", v.id, `Issued ${p.ref} v${number} (options ${optionKeys.join(", ")}) to ${contacts.map((c) => c.name).join(", ")}`, { optionKeys, recipients });
    return { versionId: v.id, number };
  }).catch(async (e) => {
    // a concurrent retry with the same key lost the race: report the version that won
    if (String(e?.message ?? e).includes("proposal_versions_idem_uq") && key) {
      const [dupe] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.idempotencyKey, key));
      return { versionId: dupe.id, number: dupe.number };
    }
    throw e;
  });
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent(`Version ${number} issued`)}&issued=${versionId}`);
}

/* ---------- Client actions ---------- */

export async function approveProposal(fd: FormData) {
  const u = await requireUser();
  const versionId = str(fd, "versionId"); const optionKey = str(fd, "optionKey");
  const rec = await clientRecipientFor(u, versionId);
  if (!rec) redirect("/client");
  const back = `/client/proposals/${versionId}`;
  if (!rec.r.canApprove) redirect(`${back}?error=` + encodeURIComponent("You can view this proposal but aren't named as an approver."));
  if (fd.get("confirm") !== "on") redirect(`${back}?error=` + encodeURIComponent("Tick the confirmation box to approve."));
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  if (v.status !== "issued") redirect(`${back}?error=` + encodeURIComponent(v.status === "superseded" ? "This version has been replaced by a newer one. Open the latest version to approve." : "This version can't be approved in its current state."));
  const snap = v.snapshot as { pricing: { options: { key: string; name: string; total: string }[] } };
  const option = snap.pricing.options.find((x) => x.key === optionKey);
  if (!option) redirect(`${back}?error=Choose an option`);
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, v.proposalId));
  try {
    await db.transaction(async (tx) => {
      await tx.insert(schema.proposalApprovals).values({ versionId, optionKey, contactId: rec.c.id, userId: u.id, approverName: u.name, comment: opt(fd, "comment"), ip, userAgent: h.get("user-agent") });
      await tx.update(schema.proposalVersions).set({ status: "approved" }).where(eq(schema.proposalVersions.id, versionId));
      await tx.update(schema.proposals).set({ status: "approved" }).where(eq(schema.proposals.id, p.id));
      await tx.update(schema.opportunities).set({ stageKey: "won", probability: 100, closedAt: new Date(), winLossReason: `Client approved ${p.ref} v${v.number} option ${optionKey}`, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, p.opportunityId));
      await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: p.opportunityId, kind: "system", body: `${u.name} approved ${p.ref} version ${v.number}, option ${optionKey} (${option.name})`, authorId: u.id });
      const [o] = await tx.select().from(schema.opportunities).where(eq(schema.opportunities.id, p.opportunityId));
      if (o.ownerId) await insertNotifications(tx, { userId: o.ownerId, title: `Approved: ${p.title}`, body: `${u.name} approved version ${v.number}, option ${optionKey}.`, href: `/app/opportunities/${o.id}/proposal` });
      await audit(tx, u.id, "proposal.approved", "proposal_version", versionId, `${u.name} approved ${p.ref} v${v.number} option ${optionKey}`, { optionKey, ip });
    });
  } catch (e) {
    if (String((e as Error).message).includes("proposal_approvals_version_uq")) redirect(`${back}?ok=This version is already approved`);
    throw e;
  }
  redirect(`${back}?ok=${encodeURIComponent("Thank you. Your approval has been recorded.")}`);
}

export async function requestRevision(fd: FormData) {
  const u = await requireUser();
  const versionId = str(fd, "versionId");
  const rec = await clientRecipientFor(u, versionId);
  if (!rec) redirect("/client");
  const body = str(fd, "body");
  const back = `/client/proposals/${versionId}`;
  if (!body) redirect(`${back}?error=Tell us what you'd like changed`);
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  if (v.status !== "issued") redirect(`${back}?error=This version can no longer be revised`);
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, v.proposalId));
  await db.transaction(async (tx) => {
    await tx.insert(schema.proposalComments).values({ versionId, userId: u.id, kind: "revision_request", body });
    await tx.update(schema.proposalVersions).set({ status: "revision_requested", revisionNote: body }).where(eq(schema.proposalVersions.id, versionId));
    await tx.update(schema.opportunities).set({ stageKey: "negotiation", probability: 75, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, p.opportunityId));
    const [o] = await tx.select().from(schema.opportunities).where(eq(schema.opportunities.id, p.opportunityId));
    if (o.ownerId) await insertNotifications(tx, { userId: o.ownerId, title: `Revision requested: ${p.title}`, body, href: `/app/opportunities/${o.id}/proposal` });
    await audit(tx, u.id, "proposal.revision_requested", "proposal_version", versionId, `${u.name} requested a revision: ${body}`);
  });
  redirect(`${back}?ok=${encodeURIComponent("Your revision request has been sent to the team.")}`);
}

export async function commentOnProposal(fd: FormData) {
  const u = await requireUser();
  const versionId = str(fd, "versionId");
  if (u.kind === "client" && !(await clientRecipientFor(u, versionId))) redirect("/client");
  if (u.kind === "supplier") redirect("/supplier");
  if (!str(fd, "body")) return;
  await db.insert(schema.proposalComments).values({ versionId, userId: u.id, kind: "comment", body: str(fd, "body") });
  redirect(str(fd, "back") || `/client/proposals/${versionId}`);
}
