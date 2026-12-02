import type { schema } from "@/db";
type A = typeof schema.accounts.$inferSelect;
type U = typeof schema.users.$inferSelect;
export function AccountFields({ a, accounts, people, me }: { a?: A; accounts: A[]; people: U[]; me: string }) {
  return (
    <div className="form-grid">
      <label className="f"><span>Name</span><input name="name" defaultValue={a?.name} required /></label>
      <label className="f"><span>Type</span><select name="kind" defaultValue={a?.kind ?? "prospect"}><option value="prospect">Prospect</option><option value="client">Client</option><option value="agency">Agency</option><option value="partner">Partner</option></select></label>
      <label className="f"><span>Parent company</span><select name="parentAccountId" defaultValue={a?.parentAccountId ?? ""}><option value="">None</option>{accounts.filter((x) => x.id !== a?.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="f"><span>Relationship owner</span><select name="ownerId" defaultValue={a?.ownerId ?? me}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="f"><span>Industry</span><input name="industry" defaultValue={a?.industry ?? ""} /></label>
      <label className="f"><span>Website</span><input name="website" defaultValue={a?.website ?? ""} /></label>
      <label className="f"><span>City</span><input name="city" defaultValue={a?.city ?? ""} /></label>
      <label className="f"><span>Country</span><input name="country" defaultValue={a?.country ?? ""} /></label>
      <label className="f"><span>Lead source</span><input name="leadSource" defaultValue={a?.leadSource ?? ""} /></label>
      <label className="f full"><span>Notes</span><textarea name="notes" defaultValue={a?.notes ?? ""} /></label>
    </div>
  );
}
