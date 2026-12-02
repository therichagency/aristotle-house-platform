import { login } from "@/app/actions/auth";
import { getUser, homeFor } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  const u = await getUser();
  if (u) redirect(homeFor(u));
  return (
    <div className="auth">
      <div className="art" />
      <div className="panel">
        <div className="box">
          <div className="row" style={{ marginBottom: 40 }}>
            <img src="/brand/AH_gaze_for_dark.svg" alt="" width={34} height={34} />
            <span className="display" style={{ fontSize: 20 }}>Aristotle House<sup style={{ fontSize: 9 }}>®</sup></span>
          </div>
          <div className="readout" style={{ marginBottom: 10 }}><span className="dot" />Sign in</div>
          <h1 style={{ fontSize: 34, marginBottom: 28 }}>We read people before we build for them.</h1>
          <form action={login} className="stack">
            <input type="hidden" name="next" value={sp.next ?? ""} />
            <label className="f"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
            <label className="f"><span>Password</span><input name="password" type="password" required autoComplete="current-password" /></label>
            {sp.error && <div className="notice bad">That email and password don't match an active account.</div>}
            <button className="btn primary" style={{ width: "100%", height: 42 }}>Sign in</button>
          </form>
          <p className="readout" style={{ marginTop: 40 }}>25.2048° N 55.2708° E · EST. 2027 · DXB</p>
        </div>
      </div>
    </div>
  );
}
