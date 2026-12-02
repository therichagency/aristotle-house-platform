import { requireUser } from "@/lib/auth";
import { submitClientBrief } from "@/app/actions/clientBrief";
import { OkNote, ErrorNote } from "@/components/ui";

export const metadata = { title: "Submit a brief" };

export default async function ClientBrief({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const f: [string, string, boolean?][] = [["title", "Project name"], ["objectives", "What should this achieve?", true], ["audience", "Who is it for?"], ["eventFormat", "Format (activation, exhibition, pop-up, tour)"], ["dates", "Dates"], ["venues", "Venues or cities"], ["budget", "Budget range"], ["deliverables", "What do you need delivered?", true], ["successMeasures", "How will you measure success?"]];
  return (
    <>
      <div className="readout"><span className="dot" />New brief</div>
      <h1 style={{ fontSize: 32, margin: "8px 0 20px" }}>Tell us what you're planning</h1>
      <OkNote m={sp.ok} /><ErrorNote e={sp.error} />
      <form action={submitClientBrief} className="card form-grid">
        {f.map(([k, label, full]) => <label key={k} className={`f ${full ? "full" : ""}`}><span>{label}</span>{k === "title" ? <input name={k} required /> : <textarea name={k} style={{ minHeight: full ? 100 : 60 }} />}</label>)}
        <div className="full"><button className="btn primary">Send brief</button></div>
      </form>
    </>
  );
}
