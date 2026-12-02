import { eq, asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { saveBrief, addConcept } from "@/app/actions/crm";
import { OkNote } from "@/components/ui";

const FIELDS: [string, string, string][] = [
  ["objectives", "Objectives", "What the client needs this to achieve"],
  ["audience", "Audience", "Who it is for, how many, what they care about"],
  ["eventFormat", "Event format", "Activation, exhibition, pop-up, multi-city tour"],
  ["dates", "Dates", "Show days, build and break windows"],
  ["venues", "Venues", "Confirmed or preferred venues and cities"],
  ["budget", "Budget", "Client budget range, inclusions, payment expectations"],
  ["scope", "Scope", "What is in and out of scope"],
  ["deliverables", "Deliverables", "Physical, digital and content outputs"],
  ["brandGuidelines", "Brand guidelines", "Links, do's and don'ts, approval routes"],
  ["clientDependencies", "Client dependencies", "Assets, approvals, access, permits the client must supply"],
  ["successMeasures", "Success measures", "KPIs: footfall, dwell, leads, content, reach"],
];

export default async function BriefPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const [brief] = await db.select().from(schema.briefs).where(eq(schema.briefs.opportunityId, id));
  const concepts = await db.select().from(schema.creativeConcepts).where(eq(schema.creativeConcepts.opportunityId, id)).orderBy(asc(schema.creativeConcepts.createdAt));
  const editable = can(u, "brief:edit");
  const b = (brief ?? {}) as unknown as Record<string, string | null>;
  return (
    <div className="split">
      <form action={saveBrief} className="card">
        <OkNote m={sp.ok} />
        <input type="hidden" name="opportunityId" value={id} />
        <div className="card-head"><h2>Structured brief</h2>{editable && <button className="btn primary sm">Save brief</button>}</div>
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="form-grid">
            {FIELDS.map(([k, label, hint]) => (
              <label key={k} className={`f ${["objectives", "scope", "deliverables"].includes(k) ? "full" : ""}`}>
                <span>{label}</span><textarea name={k} defaultValue={b[k] ?? ""} placeholder={hint} />
              </label>
            ))}
          </div>
        </fieldset>
      </form>
      <div>
        <div className="card">
          <div className="card-head"><h3>Creative routes</h3></div>
          <ul className="list-plain">
            {concepts.map((c, i) => <li key={c.id}><div className="readout">Route {String(i + 1).padStart(2, "0")}</div><div style={{ fontWeight: 600 }}>{c.title}</div><div className="muted" style={{ fontSize: 13 }}>{c.summary}</div></li>)}
          </ul>
          {editable && (
            <form action={addConcept} className="stack" style={{ marginTop: 12 }}>
              <input type="hidden" name="opportunityId" value={id} />
              <input name="title" placeholder="Route name" required />
              <textarea name="summary" placeholder="The idea in two lines" style={{ minHeight: 60 }} />
              <button className="btn sm">Add route</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
