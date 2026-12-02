import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { acceptInvitation } from "@/app/actions/auth";

export const metadata = { title: "Accept invitation" };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const [inv] = await db.select().from(schema.invitations).where(and(
    eq(schema.invitations.token, token), isNull(schema.invitations.acceptedAt),
    isNull(schema.invitations.revokedAt), gt(schema.invitations.expiresAt, new Date()),
  )).limit(1);
  return (
    <div className="auth">
      <div className="art" />
      <div className="panel">
        <div className="box">
          <div className="row" style={{ marginBottom: 40 }}>
            <img src="/brand/AH_gaze_for_dark.svg" alt="" width={34} height={34} />
            <span className="display" style={{ fontSize: 20 }}>Aristotle House<sup style={{ fontSize: 9 }}>®</sup></span>
          </div>
          {!inv ? (
            <div className="notice bad">This invitation has expired, been used or been withdrawn. Ask your Aristotle House contact for a new link.</div>
          ) : (
            <>
              <div className="readout" style={{ marginBottom: 10 }}><span className="dot" />{inv.kind === "supplier" ? "Supplier invitation" : inv.kind === "client" ? "Client invitation" : "Team invitation"}</div>
              <h1 style={{ fontSize: 30, marginBottom: 12 }}>Welcome, {inv.name.split(" ")[0]}.</h1>
              <p className="muted" style={{ marginBottom: 24 }}>Set a password for {inv.email} to continue.</p>
              <form action={acceptInvitation} className="stack">
                <input type="hidden" name="token" value={token} />
                <label className="f"><span>Password (10 characters or more)</span><input name="password" type="password" minLength={10} required autoComplete="new-password" /></label>
                {error === "short" && <div className="notice bad">Use at least 10 characters.</div>}
                {error === "invalid" && <div className="notice bad">This invitation is no longer valid.</div>}
                <button className="btn primary" style={{ width: "100%", height: 42 }}>Continue</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
