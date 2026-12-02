/** Acceptance helper: fire five simultaneous conversions of one approved version. Exactly one project may exist afterwards. */
import { eq } from "drizzle-orm";
import { db, schema, pool } from "../src/db";
import { createProjectFromVersion } from "../src/lib/projects";

async function main() {
  const versionId = process.argv[2];
  const [rania] = await db.select().from(schema.users).where(eq(schema.users.email, "rania@aristotlehouse.demo"));
  const results = await Promise.all(Array.from({ length: 5 }, () => createProjectFromVersion(versionId, { id: rania.id, role: rania.role })));
  const rows = await db.select().from(schema.projects).where(eq(schema.projects.sourceProposalVersionId, versionId));
  console.log(JSON.stringify({ results, projects: rows.length, ids: [...new Set(results.map((r) => (r.ok ? r.projectId : r.error)))] }));
}
main().then(() => pool.end());
