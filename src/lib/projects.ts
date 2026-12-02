import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/counters";
import { getOrg } from "@/lib/org";
import { planTemplate, WORKSTREAMS } from "@/lib/scheduling";
import type { ClientProposalSnapshot } from "@/lib/proposal-types";

type Actor = { id: string; role: string | null };


/**
 * Create the one project for an approved proposal version. Safe to retry and to double-click:
 * projects.source_proposal_version_id is UNIQUE, so the second attempt returns the first project.
 */
export async function createProjectFromVersion(versionId: string, u: Actor): Promise<{ ok: true; projectId: string; created: boolean } | { ok: false; error: string }> {
  const [existing] = await db.select().from(schema.projects).where(eq(schema.projects.sourceProposalVersionId, versionId));
  if (existing) return { ok: true, projectId: existing.id, created: false };
  const [v] = await db.select().from(schema.proposalVersions).where(eq(schema.proposalVersions.id, versionId));
  if (!v || v.status !== "approved") return { ok: false, error: "Only an approved proposal version can become a project." };
  const [approval] = await db.select().from(schema.proposalApprovals).where(eq(schema.proposalApprovals.versionId, versionId));
  const [p] = await db.select().from(schema.proposals).where(eq(schema.proposals.id, v.proposalId));
  const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.id, p.opportunityId));
  const [brief] = await db.select().from(schema.briefs).where(eq(schema.briefs.opportunityId, o.id));
  const recipients = await db.select().from(schema.proposalRecipients).where(eq(schema.proposalRecipients.versionId, versionId));
  const snap = v.snapshot as ClientProposalSnapshot;
  const internal = v.internalSnapshot;
  const chosen = internal?.options.find((x) => x.key === approval.optionKey);
  const org = await getOrg();
  const tz = org.settings.timezone;

  const result = await db.transaction(async (tx) => {
    const ref = await nextNumber(tx, "project", org.settings.numbering.project);
    const eventDate = o.eventDate;
    const [proj] = await tx.insert(schema.projects).values({
      ref, name: o.title, accountId: o.accountId, opportunityId: o.id, sourceProposalVersionId: versionId, selectedOptionKey: approval.optionKey,
      ownerId: o.ownerId ?? u.id, phase: "planning", currency: snap.pricing.currency,
      scopeSummary: [brief?.scope, brief?.deliverables ? "Deliverables:\n" + brief.deliverables : null, `Approved: ${p.ref} v${v.number}, option ${approval.optionKey} (${chosen?.name ?? ""})`].filter(Boolean).join("\n\n"),
      startDate: new Date().toISOString().slice(0, 10), endDate: eventDate,
    }).onConflictDoNothing({ target: schema.projects.sourceProposalVersionId }).returning();
    if (!proj) {
      const [won] = await tx.select().from(schema.projects).where(eq(schema.projects.sourceProposalVersionId, versionId));
      return { projectId: won.id, created: false };
    }
    const members = new Map<string, string>([[proj.ownerId!, "owner"]]);
    if (u.id !== proj.ownerId) members.set(u.id, u.role === "producer" ? "producer" : (u.role ?? "producer"));
    await tx.insert(schema.projectMembers).values([...members].map(([userId, role]) => ({ projectId: proj.id, userId, role })));
    if (recipients.length) await tx.insert(schema.projectContacts).values(recipients.map((r) => ({ projectId: proj.id, contactId: r.contactId })));
    await tx.insert(schema.workstreams).values(WORKSTREAMS.map((w, i) => ({ projectId: proj.id, key: w.key, name: w.name, sort: i })));
    if (chosen) {
      await tx.insert(schema.projectBudgetLines).values(chosen.lines.map((l, i) => ({ projectId: proj.id, category: l.category, description: l.description, supplierId: l.supplierId, baselineCost: l.cost, baselineSell: l.sell, forecastCost: l.cost, isPassThrough: l.isPassThrough, isFee: l.isFee, sort: i })));
    }
    let eventId: string | null = null;
    if (eventDate) {
      const [ev] = await tx.insert(schema.projectEvents).values({ projectId: proj.id, name: "Event day", city: brief?.venues?.split(/[,\n]/)[0]?.trim() || null,
        startAt: new Date(`${eventDate}T10:00:00+04:00`), endAt: new Date(`${eventDate}T22:00:00+04:00`), timezone: tz, isDateLocked: true }).returning();
      eventId = ev.id;
      await tx.insert(schema.milestones).values({ projectId: proj.id, eventId, key: "doors_open", name: "Doors open", date: eventDate, isFixed: true, isClientVisible: true });
    }
    await tx.insert(schema.milestones).values({ projectId: proj.id, key: "client_signoff", name: "Client sign-off", date: new Date(approval.approvedAt).toISOString().slice(0, 10), isFixed: true, isClientVisible: true, status: "done" });
    await tx.insert(schema.activities).values({ entityType: "opportunity", entityId: o.id, kind: "system", body: `Project ${ref} created from ${p.ref} v${v.number}`, authorId: u.id });
    await audit(tx, u.id, "project.created", "project", proj.id, `Created ${ref} from ${p.ref} v${v.number} option ${approval.optionKey}`, { versionId });
    return { projectId: proj.id, created: true };
  });
  return { ok: true, ...result };
}

export async function applyTemplateToProject(projectId: string, templateId: string, u: Actor): Promise<{ ok: true; tasks: number } | { ok: false; error: string }> {
  const [tpl] = await db.select().from(schema.projectTemplates).where(eq(schema.projectTemplates.id, templateId));
  const [proj] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!tpl || !proj) return { ok: false, error: "Template or project not found" };
  const existing = await db.select().from(schema.milestones).where(eq(schema.milestones.projectId, projectId));
  const anchors = Object.fromEntries(existing.map((m) => [m.key, { date: m.date, fixed: m.isFixed }]));
  if (!anchors.doors_open) return { ok: false, error: "Set the event date (Doors open) before applying a template." };
  const plan = planTemplate(tpl, anchors);
  const members = await db.select({ m: schema.projectMembers, u: schema.users }).from(schema.projectMembers).innerJoin(schema.users, eq(schema.users.id, schema.projectMembers.userId)).where(eq(schema.projectMembers.projectId, projectId));
  const pick = (role?: string) => (role && (members.find((x) => x.m.role === role) ?? members.find((x) => x.u.role === role))?.u.id) || proj.ownerId;
  const count = await db.transaction(async (tx) => {
    const newMs = plan.milestones.filter((m) => !m.existing);
    if (newMs.length) await tx.insert(schema.milestones).values(newMs.map((m) => ({ projectId, key: m.key, name: m.name, date: m.date, isFixed: false, isClientVisible: m.clientVisible })));
    // unique (project_id, template_task_key) makes re-applying a template a no-op for tasks already created
    const inserted = await tx.insert(schema.tasks).values(plan.tasks.map((t, i) => ({ projectId, workstreamKey: t.workstream, title: t.title, startDate: t.startDate, dueDate: t.dueDate, anchorMilestoneKey: t.anchor, offsetDays: t.offsetDays, templateTaskKey: `${tpl.key}:${t.key}`, assigneeId: pick(t.assigneeRole), priority: t.priority, checklist: t.checklist.map((x) => ({ text: x, done: false })), sort: i })))
      .onConflictDoNothing().returning({ id: schema.tasks.id });
    await tx.update(schema.projects).set({ templateAppliedId: tpl.id, phase: "production", updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
    await audit(tx, u.id, "project.template_applied", "project", projectId, `Applied template "${tpl.name}": ${newMs.length} milestones, ${inserted.length} tasks`);
    return inserted.length;
  });
  return { ok: true, tasks: count };
}

