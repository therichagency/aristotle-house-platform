import { requireInternal } from "@/lib/auth";
import { can, roleLabels } from "@/lib/permissions";
import { Nav, type NavItem } from "@/components/Nav";
import { logout } from "@/app/actions/auth";
import { Initials } from "@/components/ui";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireInternal();
  const items: NavItem[] = [
    { href: "/app", label: "My Work", exact: true },
    ...(can(u, "pipeline:view") ? [{ href: "/app/pipeline", label: "Pipeline" }] : []),
    ...(can(u, "accounts:view") ? [{ href: "/app/accounts", label: "Accounts" }] : []),
    { href: "/app/projects", label: "Projects" },
    { href: "/app/calendar", label: "Calendar" },
    { href: "/app/suppliers", label: "Suppliers" },
    { href: "/app/library", label: "Library" },
    ...(can(u, "finance:view") || can(u, "costing:approve") ? [{ href: "/app/finance", label: "Finance" }] : []),
    ...(can(u, "settings:manage") || can(u, "audit:view") ? [{ href: "/app/settings", label: "Settings" }] : []),
  ];
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <img src="/brand/AH_gaze_for_dark.svg" alt="" />
          <span>Aristotle House<sup>®</sup></span>
        </div>
        <Nav items={items} />
        <div className="foot">
          <div className="row" style={{ marginBottom: 10 }}>
            <Initials name={u.name} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{u.name}</div>
              <div className="faint" style={{ fontSize: 12 }}>{u.role ? roleLabels[u.role] : ""}</div>
            </div>
          </div>
          <form action={logout}><button className="btn ghost sm">Sign out</button></form>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <form className="search" action="/app/search"><input name="q" placeholder="Search accounts, contacts, opportunities, projects, suppliers" /></form>
          <div className="readout" style={{ marginLeft: "auto" }}>Human first · Perceive → Understand → Build</div>
        </div>
        <div className="page">{children}</div>
      </div>
    </div>
  );
}
