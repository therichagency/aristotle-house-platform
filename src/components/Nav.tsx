"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; exact?: boolean };

export function Nav({ items }: { items: NavItem[] }) {
  const p = usePathname();
  return (
    <nav className="nav">
      {items.map((i) => {
        const on = i.exact ? p === i.href : p === i.href || p.startsWith(i.href + "/");
        return <Link key={i.href} href={i.href} className={on ? "on" : ""}>{i.label}</Link>;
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
