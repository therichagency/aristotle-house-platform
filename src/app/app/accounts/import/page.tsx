import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { importAccountsCsv } from "@/app/actions/crm";
import { PageHead, ErrorNote } from "@/components/ui";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const sp = await searchParams;
  return (
    <>
      <PageHead kicker="Accounts" title="Import accounts and contacts" />
      <ErrorNote e={sp.error} />
      <form action={importAccountsCsv} className="card stack" style={{ maxWidth: 720 }}>
        <p className="muted">Upload a CSV with a header row. Columns: <code>account, kind, industry, city, country, website, contact_name, contact_email, contact_phone, contact_title</code>. Only <code>account</code> is required.</p>
        <p className="muted">Accounts that already exist (same name) are reused. Contacts whose email already exists are skipped, so re-running an import won't create duplicates.</p>
        <input type="file" name="file" accept=".csv,text/csv" required />
        <div><button className="btn primary">Import</button></div>
      </form>
    </>
  );
}
