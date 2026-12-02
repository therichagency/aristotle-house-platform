import { logout } from "@/app/actions/auth";
import { PortalNav } from "./Nav";
import { Initials } from "./ui";

export function PortalShell({ label, name, children, nav }: { label: string; name: string; children: React.ReactNode; nav?: { href: string; label: string }[] }) {
  return (
    <>
      <header className="portal-top">
        <div className="row" style={{ gap: 12 }}>
          <img src="/brand/AH_gaze_for_dark.svg" alt="" width={28} height={28} />
          <span className="display" style={{ fontSize: 15 }}>Aristotle House<sup style={{ fontSize: 8 }}>®</sup></span>
          <span className="readout" style={{ marginLeft: 6 }}><span className="dot" />{label}</span>
          {nav && <PortalNav items={nav} />}
        </div>
        <div className="row"><Initials name={name} /><span className="muted" style={{ fontSize: 13 }}>{name}</span><form action={logout}><button className="btn ghost sm">Sign out</button></form></div>
      </header>
      <main className="portal-main">{children}</main>
    </>
  );
}
