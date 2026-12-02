import Link from "next/link";
import { logout } from "@/app/actions/auth";

export function PortalShell({ label, name, children, nav }: { label: string; name: string; children: React.ReactNode; nav?: { href: string; label: string }[] }) {
  return (
    <>
      <header className="portal-top">
        <div className="row" style={{ gap: 14 }}>
          <img src="/brand/AH_gaze_for_dark.svg" alt="" width={28} height={28} />
          <span className="display" style={{ fontSize: 15 }}>Aristotle House<sup style={{ fontSize: 8 }}>®</sup></span>
          <span className="readout" style={{ marginLeft: 8 }}><span className="dot" />{label}</span>
          {nav?.map((n) => <Link key={n.href} href={n.href} className="btn ghost sm">{n.label}</Link>)}
        </div>
        <div className="row"><span className="muted" style={{ fontSize: 13 }}>{name}</span><form action={logout}><button className="btn ghost sm">Sign out</button></form></div>
      </header>
      <main className="portal-main">{children}</main>
    </>
  );
}
