import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { Tabs } from "@/components/Nav";
import { Badge, Money } from "@/components/ui";
import { getStages } from "@/lib/org";
import Link from "next/link";

export default async function OppLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const u = await requireInternal();
  assertCan(u, "pipeline:view");
  const { id } = await params;
  const [row] = await db.select({ o: schema.opportunities, a: schema.accounts }).from(schema.opportunities)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId)).where(eq(schema.opportunities.id, id));
  if (!row) notFound();
  const stage = (await getStages()).find((s) => s.key === row.o.stageKey);
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.opportunityId, id)).limit(1);
  const base = `/app/opportunities/${id}`;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="readout"><span className="dot" />{row.o.ref} · <Link href={`/app/accounts/${row.a.id}`}>{row.a.name}</Link></div>
          <h1>{row.o.title}</h1>
          <div className="row" style={{ marginTop: 10 }}><Badge s={row.o.stageKey}>{stage?.name}</Badge><Money v={row.o.value} /><span className="faint">{row.o.probability}%</span></div>
        </div>
        {project && <Link className="btn bone" href={`/app/projects/${project.id}`}>Open project {project.ref}</Link>}
      </div>
      <Tabs items={[
        { href: base, label: "Overview", exact: true },
        { href: `${base}/brief`, label: "Brief and creative" },
        ...(can(u, "costing:view") ? [{ href: `${base}/costing`, label: "Costing" }] : []),
        { href: `${base}/proposal`, label: "Proposal" },
      ]} />
      {children}
    </>
  );
}
