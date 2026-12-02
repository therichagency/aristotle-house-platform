import Link from "next/link";
import { and, count, eq, isNull, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can, roleLabels } from "@/lib/permissions";
import { Nav, type NavItem } from "@/components/Nav";
import { logout } from "@/app/actions/auth";
import { Initials } from "@/components/ui";
import { Icon } from "@/components/Icon";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireInternal();
  const [{ n: unread }] = await db.select({ n: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt)));
  const t0 = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const [{ n: dueFus }] = await db.select({ n: count() }).from(schema.followUps).where(and(eq(schema.followUps.assigneeId, u.id), isNull(schema.followUps.doneAt), lte(schema.followUps.dueDate, t0)));
  const alerts = unread + dueFus;
  const items: NavItem[] = [
    { href: "/app", label: "My Work", exact: true, icon: "home" },
    ...(can(u, "pipeline:view") ? [{ href: "/app/dashboard", label: "Dashboard", icon: "chart" }] : []),
    ...(can(u, "pipeline:view") ? [{ href: "/app/pipeline", label: "Pipeline", icon: "pipeline", section: "Sell" }] : []),
    ...(can(u, "accounts:view") ? [{ href: "/app/accounts", label: "Accounts", icon: "accounts", section: "Sell" }, { href: "/app/contacts", label: "Contacts", icon: "user", section: "Sell" }] : []),
    ...(can(u, "pipeline:view") ? [{ href: "/app/reports", label: "Sales reports", icon: "report", section: "Sell" }] : []),
    { href: "/app/projects", label: "Projects", icon: "projects", section: "Deliver" },
    { href: "/app/calendar", label: "Calendar", icon: "calendar", section: "Deliver" },
    { href: "/app/suppliers", label: "Suppliers", icon: "suppliers", section: "Deliver" },
    { href: "/app/library", label: "Library", icon: "library", section: "Deliver" },
    ...(can(u, "finance:view") || can(u, "costing:approve") ? [{ href: "/app/finance", label: "Finance", icon: "finance", section: "Run" }] : []),
    ...(can(u, "settings:manage") || can(u, "audit:view") ? [{ href: "/app/settings", label: "Settings", icon: "settings", section: "Run" }] : []),
  ];
  const quick = [
    ...(can(u, "pipeline:edit") ? [{ href: "/app/pipeline/new", label: "Enquiry", icon: "pipeline" }] : []),
    ...(can(u, "accounts:edit") ? [{ href: "/app/accounts/new", label: "Account", icon: "accounts" }] : []),
    ...(can(u, "supplier:manage") ? [{ href: "/app/suppliers/new", label: "Supplier invite", icon: "suppliers" }] : []),
  ];
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/app" className="brand">
          <img src="/brand/AH_gaze_for_dark.svg" alt="" />
          <span>Aristotle House<sup>®</sup></span>
        </Link>
        <Nav items={items} />
        <div className="foot">
          <div className="me">
            <Initials name={u.name} />
            <div className="who">
              <div style={{ fontWeight: 600, fontSize: 13 }}>{u.name}</div>
              <div className="faint" style={{ fontSize: 11.5 }}>{u.role ? roleLabels[u.role] : ""}</div>
            </div>
            <form action={logout}><button className="icon-btn" title="Sign out" style={{ width: 30, height: 30 }}><Icon name="logout" /></button></form>
          </div>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <form className="search" action="/app/search">
            <Icon name="search" />
            <input name="q" placeholder="Search accounts, contacts, deals, projects, suppliers" />
            <span className="kbd">↵</span>
          </form>
          <div className="tools">
            {quick.length > 0 && (
              <details className="menu">
                <summary className="btn primary"><Icon name="plus" />New</summary>
                <div className="pop">
                  {quick.map((q) => <Link key={q.href} href={q.href}><Icon name={q.icon} />{q.label}</Link>)}
                </div>
              </details>
            )}
            <Link href="/app" className="icon-btn" title={alerts ? `${unread} unread, ${dueFus} follow-ups due` : "Notifications"}><Icon name="bell" />{alerts > 0 && <span className="pip">{alerts > 9 ? "9+" : alerts}</span>}</Link>
          </div>
        </div>
        <div className="page">{children}</div>
      </div>
    </div>
  );
}
