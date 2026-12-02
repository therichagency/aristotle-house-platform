"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

export type NavItem = { href: string; label: string; exact?: boolean; icon?: string; section?: string };

export function Nav({ items }: { items: NavItem[] }) {
  const p = usePathname();
  let last: string | undefined;
  return (
    <nav className="nav">
      {items.map((i) => {
        const on = i.exact ? p === i.href : p === i.href || p.startsWith(i.href + "/");
        const head = i.section && i.section !== last ? i.section : null;
        last = i.section ?? last;
        return (
          <span key={i.href} style={{ display: "contents" }}>
            {head && <div className="sec">{head}</div>}
            <Link href={i.href} className={on ? "on" : ""}>{i.icon && <Icon name={i.icon} />}{i.label}</Link>
          </span>
        );
      })}
    </nav>
  );
}

export function Tabs({ items }: { items: NavItem[] }) {
  const p = usePathname();
  return (
    <div className="tabs">
      {items.map((i) => {
        const on = i.exact ? p === i.href : p === i.href || p.startsWith(i.href + "/");
        return <Link key={i.href} href={i.href} className={on ? "on" : ""}>{i.label}</Link>;
      })}
    </div>
  );
}

export function PortalNav({ items }: { items: NavItem[] }) {
  const p = usePathname();
  return (
    <nav className="portal-nav">
      {items.map((i) => {
        const on = i.href === "/client" || i.href === "/supplier" ? p === i.href || p.startsWith(i.href + "/proposals") : p === i.href || p.startsWith(i.href + "/");
        return <Link key={i.href} href={i.href} className={on ? "on" : ""}>{i.label}</Link>;
      })}
    </nav>
  );
}
