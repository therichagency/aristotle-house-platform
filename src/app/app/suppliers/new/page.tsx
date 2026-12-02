import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { SUPPLIER_CATEGORIES } from "@/lib/org";
import { inviteSupplier } from "@/app/actions/suppliers";
import { PageHead, ErrorNote } from "@/components/ui";

export default async function NewSupplier({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "supplier:manage");
  const sp = await searchParams;
  return (
    <>
      <PageHead kicker="Suppliers" title="Invite a supplier" />
      <ErrorNote e={sp.error} />
      <form action={inviteSupplier} className="card" style={{ maxWidth: 760 }}>
        <p className="muted" style={{ marginBottom: 16 }}>Onboarding is invitation-only in this release. The supplier gets a private link to set a password, complete their profile, add rates and upload licence and insurance documents. You approve them before they can be costed into proposals.</p>
        <div className="form-grid">
          <label className="f"><span>Company name</span><input name="name" required /></label>
          <label className="f"><span>Contact name</span><input name="contactName" required /></label>
          <label className="f full"><span>Contact email</span><input name="email" type="email" required /></label>
          <div className="full"><span className="readout">Expected categories</span>
            <div className="row" style={{ marginTop: 8 }}>{SUPPLIER_CATEGORIES.map((c) => <label key={c} className="row" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" name="categories" value={c} />{c}</label>)}</div>
          </div>
        </div>
        <button className="btn primary" style={{ marginTop: 16 }}>Create invitation</button>
      </form>
    </>
  );
}
