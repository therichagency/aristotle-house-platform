import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { getInternalUsers } from "@/lib/org";
import { createAccount } from "@/app/actions/crm";
import { PageHead, ErrorNote } from "@/components/ui";
import { AccountFields } from "../AccountFields";

export default async function NewAccount({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "accounts:edit");
  const sp = await searchParams;
  const accounts = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.name));
  return (
    <>
      <PageHead kicker="Accounts" title="New account" />
      <ErrorNote e={sp.error} />
      <form action={createAccount} className="card" style={{ maxWidth: 820 }}>
        <AccountFields accounts={accounts} people={await getInternalUsers()} me={u.id} />
        <button className="btn primary" style={{ marginTop: 16 }}>Create account</button>
      </form>
    </>
  );
}
