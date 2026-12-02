import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";

const esc = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // neutralise spreadsheet formula injection
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const u = await getUser();
  const { kind } = await params;
  let body = "";
  if (kind === "accounts" && can(u, "accounts:export")) {
    const rows = await db.select({ a: schema.accounts, c: schema.contacts }).from(schema.accounts)
      .leftJoin(schema.contacts, eq(schema.contacts.accountId, schema.accounts.id)).orderBy(asc(schema.accounts.name));
    body = csv(["account", "kind", "industry", "city", "country", "website", "contact_name", "contact_email", "contact_phone", "contact_title"],
      rows.map(({ a, c }) => [a.name, a.kind, a.industry, a.city, a.country, a.website, c?.name, c?.email, c?.phone, c?.title]));
  } else if (kind === "opportunities" && can(u, "pipeline:export")) {
    const rows = await db.select({ o: schema.opportunities, a: schema.accounts, owner: schema.users }).from(schema.opportunities)
      .innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId)).leftJoin(schema.users, eq(schema.users.id, schema.opportunities.ownerId));
    body = csv(["ref", "title", "account", "stage", "owner", "source", "value", "currency", "probability", "pitch_deadline", "event_date", "expected_close", "next_action", "next_action_due", "win_loss_reason"],
      rows.map(({ o, a, owner }) => [o.ref, o.title, a.name, o.stageKey, owner?.name, o.source, o.value, o.currency, o.probability, o.pitchDeadline, o.eventDate, o.expectedCloseDate, o.nextAction, o.nextActionDue, o.winLossReason]));
  } else if (kind === "contacts" && can(u, "accounts:export")) {
    const rows = await db.select({ c: schema.contacts, a: schema.accounts }).from(schema.contacts).innerJoin(schema.accounts, eq(schema.accounts.id, schema.contacts.accountId)).orderBy(asc(schema.contacts.name));
    body = csv(["name", "title", "email", "phone", "account", "decision_maker", "procurement"], rows.map(({ c, a }) => [c.name, c.title, c.email, c.phone, a.name, c.isDecisionMaker ? "yes" : "no", c.isProcurement ? "yes" : "no"]));
  } else if (kind === "suppliers" && can(u, "supplier:view")) {
    const rows = await db.select().from(schema.suppliers).orderBy(asc(schema.suppliers.name));
    const sens = can(u, "supplier:sensitive");
    body = csv(["name", "status", "categories", "coverage", "email", "phone", ...(sens ? ["trade_licence_no", "trade_licence_expiry", "insurance_expiry"] : [])],
      rows.map((s) => [s.name, s.status, s.categories.join("; "), s.coverage.join("; "), s.email, s.phone, ...(sens ? [s.tradeLicenceNo, s.tradeLicenceExpiry, s.insuranceExpiry] : [])]));
  } else if (kind === "tasks" && can(u, "project:view")) {
    const rows = await db.select({ t: schema.tasks, p: schema.projects, a: schema.users }).from(schema.tasks)
      .innerJoin(schema.projects, eq(schema.projects.id, schema.tasks.projectId)).leftJoin(schema.users, eq(schema.users.id, schema.tasks.assigneeId));
    body = csv(["project", "workstream", "task", "status", "priority", "assignee", "start", "due"],
      rows.map(({ t, p, a }) => [p.ref, t.workstreamKey, t.title, t.status, t.priority, a?.name, t.startDate, t.dueDate]));
  } else {
    return new Response("Not found", { status: 404 });
  }
  await audit(db, u!.id, "export.csv", kind, null, `Exported ${kind} to CSV`);
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="aristotle-house-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
}
