"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Role } from "@/modules/auth/session";
import { signOut } from "@/app/login/actions";
import { ClubCrest } from "@/components/ClubCrest";
import { Icon, type IconName } from "@/components/Icon";

export type SidebarClub = {
  name: string;
  short_name: string | null;
  color: string | null;
  logo_url: string | null;
  teamName: string | null;
  seasonName?: string | null;
};

type Item = { href: string; label: string; short: string; icon: IconName };

const NAV: Record<Role, Item[]> = {
  coach: [
    { href: "/coach", label: "Dashboard", short: "Home", icon: "home" },
    { href: "/coach/roster", label: "Team roster", short: "Roster", icon: "users" },
    { href: "/coach/status", label: "Player status", short: "Status", icon: "check" },
    { href: "/coach/orders", label: "Orders", short: "Orders", icon: "list" },
    { href: "/coach/products", label: "Club products", short: "Products", icon: "shirt" },
  ],
  club_admin: [
    { href: "/club", label: "Club overview", short: "Home", icon: "home" },
    { href: "/club/teams", label: "Teams", short: "Teams", icon: "shield" },
    { href: "/club/orders", label: "Team orders", short: "Orders", icon: "list" },
    { href: "/coach/orders/new", label: "New order", short: "New", icon: "plus" },
    { href: "/coach/roster", label: "Rosters", short: "Rosters", icon: "edit" },
    { href: "/coach/status", label: "Player status", short: "Status", icon: "check" },
    { href: "/coach/products", label: "Club products", short: "Products", icon: "shirt" },
    { href: "/club/coaches", label: "Coaches", short: "Coaches", icon: "users" },
  ],
  tgf_admin: [
    { href: "/admin", label: "Overview", short: "Home", icon: "grid" },
    { href: "/admin/orders", label: "Team orders", short: "Orders", icon: "list" },
    { href: "/admin/clubs", label: "Clubs & teams", short: "Clubs", icon: "shield" },
    { href: "/admin/catalog", label: "Products & prices", short: "Products", icon: "tag" },
    { href: "/admin/parent-orders", label: "Parent orders", short: "Parents", icon: "bag" },
    { href: "/admin/cashback", label: "Cashback", short: "Cashback", icon: "percent" },
    { href: "/admin/store-review", label: "Store review", short: "Review", icon: "alert" },
    { href: "/admin/shopify", label: "Shopify", short: "Shopify", icon: "bag" },
    { href: "/admin/team", label: "TGF team", short: "Team", icon: "key" },
  ],
};

const ROLE_LABEL: Record<Role, string> = { coach: "Coach", club_admin: "Club admin", tgf_admin: "TGF admin" };

/** Desktop: dark side menu. Mobile (≤820px, CSS): top bar with the club + bottom tab bar. */
/** badges: a count shown next to a menu item (e.g. orders waiting for the club admin's approval). */
export function Sidebar({
  role,
  name,
  club,
  badges = {},
}: {
  role: Role;
  name: string;
  club?: SidebarClub | null;
  badges?: Record<string, number>;
}) {
  const path = usePathname();
  const items = NAV[role];
  // Highlight the clicked item right away, before the next screen finishes loading.
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => setPending(null), [path]);
  // Longest matching prefix wins, so "/coach/orders" does not also light up "/coach".
  const current = items
    .filter((i) => path === i.href || path.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const active = pending ?? current;
  const clubLine = club ? [club.teamName ?? (role === "club_admin" ? "All teams" : null), club.seasonName ? `Season ${club.seasonName}` : null].filter(Boolean).join(" · ") : "";

  return (
    <>
      <aside className="side">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/tgf-logo-white.png" alt="The Goal Factory" className="side-logo" />
          <div className="side-sub">Club portal</div>
        </div>
        {club && (
          <div className="side-club">
            <ClubCrest club={club} size={44} />
            <div>
              <b>{club.name}</b>
              <small>{clubLine}</small>
            </div>
          </div>
        )}
        <nav aria-label="Main">
          {items.map((i) => (
            <Link key={i.href} href={i.href} aria-current={active === i.href ? "page" : undefined} onClick={() => i.href !== current && setPending(i.href)}>
              <Icon name={i.icon} />
              {i.label}
              {badges[i.href] ? (
                <span className="navbadge" aria-label={`${badges[i.href]} need your approval`}>{badges[i.href]}</span>
              ) : null}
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

      <header className="mtop">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/tgf-logo-white.png" alt="The Goal Factory" style={{ height: 26, width: "auto" }} />
        <div className="row" style={{ gap: 10 }}>
          <div style={{ textAlign: "right", fontSize: 12, lineHeight: 1.3 }}>
            <strong>{club?.name ?? ROLE_LABEL[role]}</strong>
            <div style={{ color: "var(--side-muted)" }}>{club ? clubLine : name}</div>
          </div>
          {club && <ClubCrest club={club} size={36} />}
          <form action={signOut}>
            <button type="submit" aria-label="Sign out" style={{ background: "none", border: 0, color: "var(--side-muted)", fontSize: 12, cursor: "pointer", padding: 0 }}>
              Sign out
            </button>
          </form>
        </div>
      </header>

      <nav className="tabbar" aria-label="Main (mobile)">
        {items.filter((i) => i.href !== "/admin/shopify" && i.href !== "/admin/store-review").map((i) => (
          <Link key={i.href} href={i.href} aria-current={active === i.href ? "page" : undefined} onClick={() => i.href !== current && setPending(i.href)}>
            <span style={{ position: "relative", display: "inline-flex" }}>
              <Icon name={i.icon} />
              {badges[i.href] ? <span className="navbadge navbadge--dot">{badges[i.href]}</span> : null}
            </span>
            {i.short}
          </Link>
        ))}
      </nav>
    </>
  );
}
