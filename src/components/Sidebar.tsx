"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/modules/auth/session";
import { signOut } from "@/app/login/actions";

const NAV: Record<Role, { href: string; label: string }[]> = {
  coach: [
    { href: "/coach", label: "Dashboard" },
    { href: "/coach/roster", label: "Team Roster" },
    { href: "/coach/orders", label: "Orders" },
    { href: "/coach/products", label: "Club Products" },
  ],
  club_admin: [
    { href: "/club", label: "Club Overview" },
    { href: "/club/orders", label: "Team Orders" },
    { href: "/club/coaches", label: "Coaches" },
  ],
  tgf_admin: [
    { href: "/admin", label: "Overview" },
    { href: "/admin/orders", label: "Team Orders" },
    { href: "/admin/clubs", label: "Clubs & Teams" },
    { href: "/admin/catalog", label: "Products & Prices" },
    { href: "/admin/parent-orders", label: "Parent Orders" },
    { href: "/admin/team", label: "TGF Team" },
  ],
};

const ROLE_LABEL: Record<Role, string> = { coach: "Coach", club_admin: "Club admin", tgf_admin: "TGF admin" };

export function Sidebar({ role, name }: { role: Role; name: string }) {
  const path = usePathname();
  const items = NAV[role];
  // Longest matching prefix wins, so "/coach/orders" does not also light up "/coach".
  const current = items
    .filter((i) => path === i.href || path.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="side">
      <div className="brand">
        <b>THE GOAL FACTORY</b>
        <span>Club Portal</span>
      </div>
      <nav className="nav" aria-label="Main">
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={current === i.href ? "page" : undefined}>
            {i.label}
          </Link>
        ))}
      </nav>
      <div className="side-foot">
        <b>{name || "Signed in"}</b>
        <small>{ROLE_LABEL[role]}</small>
        <form action={signOut}>
          <button type="submit">Sign out</button>
        </form>
      </div>
    </aside>
  );
}
