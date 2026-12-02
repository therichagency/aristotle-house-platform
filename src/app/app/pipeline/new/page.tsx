import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { getInternalUsers } from "@/lib/org";
import { createEnquiry } from "@/app/actions/crm";
import { PageHead, ErrorNote } from "@/components/ui";

export const metadata = { title: "Log enquiry" };

export default async function NewEnquiry({ searchParams }: { searchParams: Promise<{ error?: string; accountId?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "pipeline:edit");
  const sp = await searchParams;
  const accounts = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.name));
  const people = await getInternalUsers();
  return (
    <>
      <PageHead kicker="Pipeline" title="Log an enquiry" />
      <ErrorNote e={sp.error} />
      <form action={createEnquiry} className="card" style={{ maxWidth: 860 }}>
        <div className="form-grid">
          <label className="f full"><span>What is it?</span><input name="title" placeholder="e.g. Ramadan night market pop-up" required /></label>
          <label className="f"><span>Existing account</span>
            <select name="accountId" defaultValue={sp.accountId ?? ""}><option value="">New account…</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
          <label className="f"><span>Or new account name</span><input name="newAccountName" placeholder="Company name" /></label>
          <label className="f"><span>Source</span>
            <select name="source" defaultValue="inbound"><option value="inbound">Inbound</option><option value="referral">Referral</option><option value="tender">Tender</option><option value="rfp">RFP</option><option value="outbound">Outbound</option></select>
          </label>
          <label className="f"><span>Owner</span>
            <select name="ownerId" defaultValue={u.id}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
          <label className="f"><span>Indicative value (AED)</span><input name="value" inputMode="decimal" placeholder="0" /></label>
          <label className="f"><span>Event date</span><input name="eventDate" type="date" /></label>
          <label className="f"><span>Pitch deadline</span><input name="pitchDeadline" type="date" /></label>
          <label className="f"><span>Expected decision</span><input name="expectedCloseDate" type="date" /></label>
          <label className="f"><span>Next action</span><input name="nextAction" placeholder="e.g. Call to qualify budget" /></label>
          <label className="f"><span>Next action due</span><input name="nextActionDue" type="date" /></label>
          <div className="full"><hr /><div className="readout" style={{ marginBottom: 10 }}>Contact</div></div>
          <label className="f"><span>Name</span><input name="contactName" /></label>
          <label className="f"><span>Title</span><input name="contactTitle" /></label>
          <label className="f"><span>Email</span><input name="contactEmail" type="email" /></label>
          <label className="f"><span>Phone</span><input name="contactPhone" /></label>
          <label className="row"><input type="checkbox" name="contactDecisionMaker" /> Decision-maker</label>
          <label className="f full"><span>Notes</span><textarea name="notes" placeholder="How it came in, what they said" /></label>
        </div>
        <div className="row" style={{ marginTop: 16 }}><button className="btn primary">Log enquiry</button></div>
      </form>
    </>
  );
}
