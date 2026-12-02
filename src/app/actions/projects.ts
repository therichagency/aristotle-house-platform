"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createProjectFromVersion, applyTemplateToProject } from "@/lib/projects";
import { str, opt, intOr } from "@/lib/form";

export type ConvertResult = { ok: true; projectId: string; created: boolean } | { ok: false; error: string };

export async function convertToProject(versionId: string): Promise<ConvertResult> {
  const u = await requireInternal();
  if (!can(u, "project:create")) return { ok: false, error: "You don't have permission to create projects." };
  const r = await createProjectFromVersion(versionId, u);
  if (r.ok) revalidatePath("/app/projects");
  return r;
}

export async function applyTemplate(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId"); const templateId = str(fd, "templateId");
  const r = await applyTemplateToProject(projectId, templateId, u);
  if (!r.ok) redirect(`/app/projects/${projectId}/template?templateId=${templateId}&error=` + encodeURIComponent(r.error));
  redirect(`/app/projects/${projectId}/tasks?ok=${encodeURIComponent(`Template applied: ${r.tasks} tasks scheduled`)}`);
}

export async function createTask(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId");
  if (!str(fd, "title")) redirect(`/app/projects/${projectId}/tasks`);
  await db.insert(schema.tasks).values({ projectId, title: str(fd, "title"), workstreamKey: str(fd, "workstreamKey") || "account", assigneeId: opt(fd, "assigneeId"), dueDate: opt(fd, "dueDate"), startDate: opt(fd, "startDate") ?? opt(fd, "dueDate"), priority: str(fd, "priority") || "normal", parentTaskId: opt(fd, "parentTaskId"), eventId: opt(fd, "eventId") });
  revalidatePath(`/app/projects/${projectId}`);
  redirect(str(fd, "back") || `/app/projects/${projectId}/tasks`);
}

async function canTouchTask(taskId: string) {
  const u = await requireInternal();
  const [t] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, taskId));
  if (!t) throw new Error("Task not found");
  // editors can change anything; everyone else can update tasks assigned to them
  if (!can(u, "project:edit") && t.assigneeId !== u.id) throw new Error("You can only update tasks assigned to you.");
  return { u, t };
}

export async function setTaskStatus(fd: FormData) {
  const { u, t } = await canTouchTask(str(fd, "taskId"));
  const status = str(fd, "status");
  if (!["todo", "in_progress", "blocked", "done"].includes(status)) return;
  await db.update(schema.tasks).set({ status, completedAt: status === "done" ? new Date() : null, updatedAt: new Date() }).where(eq(schema.tasks.id, t.id));
  if (status === "blocked") await audit(db, u.id, "task.blocked", "task", t.id, `Blocked: ${t.title}`);
  revalidatePath(`/app/projects/${t.projectId}`);
  revalidatePath("/app");
}

export async function updateTask(fd: FormData) {
  const { u, t } = await canTouchTask(str(fd, "taskId"));
  const checklist = str(fd, "checklist").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => ({ done: l.startsWith("[x]"), text: l.replace(/^\[(x| )\]\s*/, "") }));
  const editor = can(u, "project:edit");
  await db.update(schema.tasks).set({
    ...(editor ? { title: str(fd, "title") || t.title, assigneeId: opt(fd, "assigneeId"), workstreamKey: str(fd, "workstreamKey") || t.workstreamKey, priority: str(fd, "priority") || t.priority, startDate: opt(fd, "startDate"), dueDate: opt(fd, "dueDate"), estimateHours: opt(fd, "estimateHours") } : {}),
    description: opt(fd, "description"), status: str(fd, "status") || t.status, checklist, updatedAt: new Date(),
    completedAt: str(fd, "status") === "done" ? (t.completedAt ?? new Date()) : null,
  }).where(eq(schema.tasks.id, t.id));
  if (str(fd, "comment")) await db.insert(schema.taskComments).values({ taskId: t.id, userId: u.id, body: str(fd, "comment") });
  redirect(`/app/projects/${t.projectId}/tasks/${t.id}?ok=Saved`);
}

export async function bulkTasks(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId");
  const ids = fd.getAll("taskIds").map(String);
  const back = str(fd, "back") || `/app/projects/${projectId}/tasks`;
  if (!ids.length) redirect(back);
  const op = str(fd, "op");
  const tasks = await db.select().from(schema.tasks).where(and(eq(schema.tasks.projectId, projectId), inArray(schema.tasks.id, ids)));
  await db.transaction(async (tx) => {
    for (const t of tasks) {
      if (op === "assign") await tx.update(schema.tasks).set({ assigneeId: opt(fd, "assigneeId") }).where(eq(schema.tasks.id, t.id));
      if (op === "shift") {
        const n = intOr(fd, "days", 0);
        const sh = (d: string | null) => (d ? new Date(new Date(d + "T12:00:00Z").getTime() + n * 864e5).toISOString().slice(0, 10) : d);
        await tx.update(schema.tasks).set({ dueDate: sh(t.dueDate), startDate: sh(t.startDate) }).where(eq(schema.tasks.id, t.id));
      }
      if (op === "status") await tx.update(schema.tasks).set({ status: str(fd, "status") || t.status, completedAt: str(fd, "status") === "done" ? new Date() : null }).where(eq(schema.tasks.id, t.id));
    }
    await audit(tx, u.id, `tasks.bulk_${op}`, "project", projectId, `Bulk ${op} on ${tasks.length} tasks`);
  });
  redirect(back);
}

export async function saveMilestone(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const id = str(fd, "milestoneId");
  const [m] = await db.select().from(schema.milestones).where(eq(schema.milestones.id, id));
  const date = str(fd, "date");
  const back = `/app/projects/${m.projectId}/schedule`;
  if (m.isFixed && date !== m.date) {
    // confirmed dates move only when an authorised user explicitly unlocks them
    if (!(u.role === "admin" || u.role === "producer") || fd.get("unlock") !== "on") redirect(`${back}?error=` + encodeURIComponent(`"${m.name}" is a confirmed date. Tick "Unlock confirmed date" to move it (Leadership or Producer only).`));
  }
  await db.transaction(async (tx) => {
    await tx.update(schema.milestones).set({ name: str(fd, "name") || m.name, date: date || m.date, isClientVisible: fd.get("isClientVisible") === "on", status: str(fd, "status") || m.status, isFixed: m.isFixed && fd.get("unlock") !== "on" ? true : fd.get("isFixed") === "on" }).where(eq(schema.milestones.id, id));
    if (date && date !== m.date) await audit(tx, u.id, m.isFixed ? "milestone.confirmed_date_changed" : "milestone.moved", "milestone", id, `${m.name}: ${m.date} → ${date}`);
  });
  redirect(`${back}?ok=Saved`);
}

export async function addProjectEvent(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId");
  const date = str(fd, "date"); const end = str(fd, "endDate") || date;
  if (!date) redirect(`/app/projects/${projectId}/schedule?error=Pick a date`);
  await db.transaction(async (tx) => {
    const [ev] = await tx.insert(schema.projectEvents).values({ projectId, name: str(fd, "name") || "Show day", city: opt(fd, "city"), venueId: opt(fd, "venueId"),
      startAt: new Date(`${date}T${str(fd, "startTime") || "10:00"}:00+04:00`), endAt: new Date(`${end}T${str(fd, "endTime") || "22:00"}:00+04:00`), isDateLocked: fd.get("locked") === "on" }).returning();
    await audit(tx, u.id, "project.event_added", "project", projectId, `Added ${ev.name} on ${date}`);
  });
  redirect(`/app/projects/${projectId}/schedule?ok=Event added`);
}

export async function addMember(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId");
  await db.insert(schema.projectMembers).values({ projectId, userId: str(fd, "userId"), role: str(fd, "role") || "producer" }).onConflictDoUpdate({ target: [schema.projectMembers.projectId, schema.projectMembers.userId], set: { role: str(fd, "role") || "producer" } });
  redirect(`/app/projects/${projectId}?ok=Team updated`);
}

export async function setPhase(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const projectId = str(fd, "projectId"); const phase = str(fd, "phase");
  if (!["planning", "production", "live", "reconciliation", "closed"].includes(phase)) return;
  await db.update(schema.projects).set({ phase }).where(eq(schema.projects.id, projectId));
  await audit(db, u.id, "project.phase", "project", projectId, `Phase set to ${phase}`);
  redirect(`/app/projects/${projectId}`);
}

export async function updateBudgetLine(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:budget");
  const id = str(fd, "lineId");
  const [l] = await db.select().from(schema.projectBudgetLines).where(eq(schema.projectBudgetLines.id, id));
  const num = (k: string, d: string) => (/^-?\d+(\.\d+)?$/.test(str(fd, k)) ? str(fd, k) : d);
  await db.update(schema.projectBudgetLines).set({ committedCost: num("committedCost", l.committedCost), actualCost: num("actualCost", l.actualCost), forecastCost: num("forecastCost", l.forecastCost) }).where(eq(schema.projectBudgetLines.id, id));
  await audit(db, u.id, "budget.line_updated", "project", l.projectId, `${l.description}: committed ${num("committedCost", l.committedCost)}, actual ${num("actualCost", l.actualCost)}, forecast ${num("forecastCost", l.forecastCost)}`);
  redirect(`/app/projects/${l.projectId}/budget?ok=Saved`);
}

export async function addHold(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const date = str(fd, "date"); const end = str(fd, "endDate") || date;
  const back = str(fd, "back") || "/app/calendar";
  if (!date || !str(fd, "title")) redirect(back);
  await db.insert(schema.calendarItems).values({ projectId: opt(fd, "projectId"), venueId: opt(fd, "venueId"), userId: opt(fd, "userId"), kind: str(fd, "kind") || "venue_hold", title: str(fd, "title"), status: str(fd, "status") || "provisional",
    startAt: new Date(`${date}T00:00:00+04:00`), endAt: new Date(`${end}T23:59:00+04:00`), allDay: true, holdExpiresAt: opt(fd, "holdExpires") ? new Date(`${str(fd, "holdExpires")}T23:59:00+04:00`) : null });
  await audit(db, u.id, "calendar.hold_added", "calendar_item", null, `${str(fd, "title")} (${str(fd, "status") || "provisional"}) ${date}`);
  redirect(back);
}

export async function setHoldStatus(fd: FormData) {
  const u = await requireInternal();
  assertCan(u, "project:edit");
  const id = str(fd, "id"); const status = str(fd, "status");
  if (!["provisional", "confirmed", "released"].includes(status)) return;
  await db.update(schema.calendarItems).set({ status }).where(eq(schema.calendarItems.id, id));
  await audit(db, u.id, `calendar.hold_${status}`, "calendar_item", id, `Hold ${status}`);
  redirect(str(fd, "back") || "/app/calendar");
}
