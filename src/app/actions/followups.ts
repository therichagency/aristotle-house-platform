"use server";
import { revalidatePath } from "next/cache";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { insertNotifications } from "@/lib/email";
import { str, opt } from "@/lib/form";
import { addDays } from "@/lib/scheduling";

const today = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);

export async function addFollowUp(fd: FormData) {
  const u = await requireInternal();
  const entityType = str(fd, "entityType"); const entityId = str(fd, "entityId");
  if (!["opportunity", "account", "contact"].includes(entityType) || !entityId) return;
  const title = str(fd, "title"); if (!title) return;
  const quick = str(fd, "quick");
  const dueDate = opt(fd, "dueDate") ?? addDays(today(), quick === "week" ? 7 : quick === "tomorrow" ? 1 : quick === "3d" ? 3 : 0);
  const assigneeId = opt(fd, "assigneeId") ?? u.id;
  await db.transaction(async (tx) => {
    await tx.insert(schema.followUps).values({ entityType, entityId, title, kind: str(fd, "kind") || "call", dueDate, assigneeId, createdBy: u.id });
    if (assigneeId !== u.id) await insertNotifications(tx, { userId: assigneeId, title: `Follow-up for you: ${title}`, body: `${u.name} asked you to follow up by ${dueDate}.`, href: str(fd, "back") || "/app" });
    if (entityType === "opportunity") await tx.update(schema.opportunities).set({ nextAction: title, nextActionDue: dueDate, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, entityId));
  });
  revalidatePath(str(fd, "back") || "/app");
}

export async function completeFollowUp(fd: FormData) {
  const u = await requireInternal();
  const id = str(fd, "id");
  const [f] = await db.select().from(schema.followUps).where(eq(schema.followUps.id, id));
  if (!f || f.doneAt) return;
  const outcome = str(fd, "outcome");
  await db.transaction(async (tx) => {
    await tx.update(schema.followUps).set({ doneAt: new Date() }).where(eq(schema.followUps.id, id));
    await tx.insert(schema.activities).values({ entityType: f.entityType, entityId: f.entityId, kind: f.kind === "todo" ? "note" : f.kind, body: `${f.title}${outcome ? ` - ${outcome}` : " (done)"}`, authorId: u.id });
    if (f.entityType === "opportunity") {
      const list = await tx.select().from(schema.followUps).where(and(eq(schema.followUps.entityType, "opportunity"), eq(schema.followUps.entityId, f.entityId), isNull(schema.followUps.doneAt))).orderBy(asc(schema.followUps.dueDate));
      const open = list.find((x) => x.id !== id) ?? null;
      await tx.update(schema.opportunities).set({ nextAction: open?.title ?? null, nextActionDue: open?.dueDate ?? null, lastActivityAt: new Date() }).where(eq(schema.opportunities.id, f.entityId));
    }
  });
  revalidatePath(str(fd, "back") || "/app");
}

export async function snoozeFollowUp(fd: FormData) {
  await requireInternal();
  const id = str(fd, "id"); const days = Number(str(fd, "days") || "1");
  const [f] = await db.select().from(schema.followUps).where(eq(schema.followUps.id, id));
  if (!f) return;
  const base = f.dueDate < today() ? today() : f.dueDate;
  await db.update(schema.followUps).set({ dueDate: addDays(base, days) }).where(eq(schema.followUps.id, id));
  revalidatePath(str(fd, "back") || "/app");
}
