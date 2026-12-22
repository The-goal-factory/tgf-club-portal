"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "@/components/Icon";

type Team = { id: string; name: string };

/** Club admins working in the coach screens: shows which team they are acting on and lets them
 *  switch. Hidden on a single order (that page always uses the order's own team). */
export function TeamSwitcher({ teams, current, asClubAdmin = true }: { teams: Team[]; current: string; asClubAdmin?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();
  // Not on a single order (it uses the order's own team) nor on club products (club-wide).
  if (/^\/coach\/orders\/(?!new$)[^/]+$/.test(path) || path === "/coach/products") return null;

  return (
    <div className="notice" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <Icon name="shield" />
      <span>
        <b>{asClubAdmin ? "Club admin" : "Your teams"}</b> · working on team
      </span>
      <select
        className="input"
        style={{ width: "auto", minWidth: 200 }}
        value={current}
        disabled={pending}
        aria-label="Team"
        onChange={(e) => {
          const team = e.target.value;
          start(() => {
            window.location.href = `/coach/switch?team=${encodeURIComponent(team)}&next=${encodeURIComponent(path)}`;
          });
        }}
      >
        {teams.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </select>
      {asClubAdmin && (
        <button type="button" className="btn btn--quiet" style={{ marginLeft: "auto" }} onClick={() => router.push("/club")}>
          Back to club overview
        </button>
      )}
    </div>
  );
}
