/**
 * Go live: removes every demo record and creates the first real Leadership account.
 *   npm run go-live -- --confirm --name "Full Name" --email you@company.com
 * Keeps: organisation settings, pipeline stages, proposal/budget/project templates and the internal rate card.
 * Removes: all people, accounts, deals, suppliers, proposals, projects, files records, creative, activity and audit history.
 * Uploaded files in storage are not deleted by this script.
 */
import { sql, eq } from "drizzle-orm";
import { db, schema, pool } from "../src/db";
import { createInvitation } from "../src/lib/invites";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };

async function main() {
  const name = arg("name"); const email = arg("email")?.toLowerCase();
  if (!process.argv.includes("--confirm") || !name || !email) {
    console.log('This deletes all demo data. Run: npm run go-live -- --confirm --name "Full Name" --email you@company.com');
    return;
  }
  const wipe = ["quote_responses", "quote_requests", "follow_ups", "creative_decisions", "creative_comments", "creative_versions", "creative_assets", "notifications", "audit_log", "calendar_items",
    "project_budget_lines", "task_comments", "tasks", "milestones", "workstreams", "project_events", "venues", "project_contacts", "project_members", "projects",
    "proposal_comments", "proposal_approvals", "proposal_recipients", "proposal_versions", "proposal_sections", "proposals", "approval_requests", "estimate_changes", "estimate_lines", "estimate_options", "estimates",
    "supplier_rates", "supplier_users", "suppliers", "files", "creative_concepts", "briefs", "opportunities", "activities", "contacts", "billing_entities", "brands", "accounts", "invitations", "sessions"];
  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`truncate ${wipe.join(", ")} cascade`));
    await tx.execute(sql.raw(`delete from users`));
    await tx.execute(sql.raw(`delete from counters`));
    const [u] = await tx.insert(schema.users).values({ email, name, kind: "internal", role: "admin", isActive: true }).returning();
    const inv = await createInvitation(tx, { email, name, kind: "internal", invitedBy: u.id });
    console.log(`Demo data removed. ${name} is Leadership. Set a password here (valid 14 days):\n${inv.url}`);
  });
  void eq;
}
main().then(() => pool.end()).catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
