"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/modules/auth/session";
import { signOut } from "@/app/login/actions";
import { BrandLogo } from "@/components/BrandLogo";
import { ClubCrest } from "@/components/ClubCrest";

export type SidebarClub = {
  name: string;
  short_name: string | null;
  color: string | null;
  logo_url: string | null;
  teamName: string | null;
};

const NAV: Record<Role, { href: string; label: string }[]> = {
  coach: [
    { href: "/coach", label: "Dashboard" },
    { href: "/coach/roster", label: "Team Roster" },
    { href: "/coach/orders", label: "Orders" },
    { href: "/coach/products", label: "Club Products" },
  ],
  club_admin: [
    { href: "/club", label: "Club Overview" },
    { href: "/club/teams", label: "Teams" },
    { href: "/club/orders", label: "Team Orders" },
    { href: "/club/coaches", label: "Coaches" },
  ],
  tgf_admin: [
    { href: "/admin", label: "Overview" },
    { href: "/admin/orders", label: "Team Orders" },
    { href: "/admin/clubs", label: "Clubs & Teams" },
    { href: "/admin/catalog", label: "Products & Prices" },
    { href: "/admin/parent-orders", label: "Parent Orders" },
    { href: "/admin/cashback", label: "Cashback" },
    { href: "/admin/team", label: "TGF Team" },
  ],
};

const ROLE_LABEL: Record<Role, string> = { coach: "Coach", club_admin: "Club admin", tgf_admin: "TGF admin" };

export function Sidebar({ role, name, club }: { role: Role; name: string; club?: SidebarClub | null }) {
  const path = usePathname();
  const items = NAV[role];
  // Longest matching prefix wins, so "/coach/orders" does not also light up "/coach".
  const current = items
    .filter((i) => path === i.href || path.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="side">
      <BrandLogo width={176} caption="Club Portal" />
      {club && (
        <div className="side-club">
          <ClubCrest club={club} size={44} />
          <div>
            <b>{club.name}</b>
            <small>{club.teamName ?? (role === "club_admin" ? "All teams" : "")}</small>
          </div>
        </div>
      )}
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
