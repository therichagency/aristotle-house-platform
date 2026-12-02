import { notFound } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { Tabs } from "@/components/Nav";
import { Badge } from "@/components/ui";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const u = await requireInternal();
  assertCan(u, "project:view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = await db.select({ p: schema.projects, a: schema.accounts }).from(schema.projects).innerJoin(schema.accounts, eq(schema.accounts.id, schema.projects.accountId)).where(eq(schema.projects.id, id));
  if (!row) notFound();
  const base = `/app/projects/${id}`;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="readout"><span className="dot" />{row.p.ref} · <Link href={`/app/accounts/${row.a.id}`}>{row.a.name}</Link></div>
          <h1>{row.p.name}</h1>
          <div className="row" style={{ marginTop: 10 }}><Badge s={row.p.phase} />{row.p.opportunityId && <Link className="link" style={{ fontSize: 13 }} href={`/app/opportunities/${row.p.opportunityId}/proposal`}>Source proposal</Link>}</div>
        </div>
      </div>
      <Tabs items={[
        { href: base, label: "Overview", exact: true },
        { href: `${base}/tasks`, label: "Tasks" },
        { href: `${base}/schedule`, label: "Milestones and events" },
        { href: `${base}/creative`, label: "Creative review" },
        { href: `${base}/calendar`, label: "Calendar" },
        ...(can(u, "project:budget") || can(u, "finance:view") || u.role === "account_manager" ? [{ href: `${base}/budget`, label: "Budget" }] : []),
      ]} />
      {children}
    </>
  );
}
