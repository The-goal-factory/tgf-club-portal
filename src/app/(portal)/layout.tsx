import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { TEAM_COOKIE } from "@/modules/auth/workspace";
import { Sidebar, type SidebarClub } from "@/components/Sidebar";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/modules/auth/session";

// Every portal page depends on the signed-in user and RLS: never prerender or share cached output.
export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?error=no-access");

  // Coaches and club admins see their own club's crest and name at the top of the menu.
  let club: SidebarClub | null = null;
  const badges: Record<string, number> = {};
  // A coach with several teams works on the one chosen in the coach screens (cookie, checked
  // against their own memberships); the sidebar shows that team and its club.
  let coachTeamId = session.teamId;
  let clubId = session.clubId;
  if (session.role === "coach") {
    const chosen = (await cookies()).get(TEAM_COOKIE)?.value;
    const m = session.memberships.find((x) => x.role === "coach" && x.team_id === chosen);
    if (m) {
      coachTeamId = m.team_id;
      clubId = m.club_id;
    }
  }
  if (session.role !== "tgf_admin" && clubId) {
    const supabase = await createClient();
    // One round of queries in parallel: club, and the coach's team (or the club's current season).
    const [clubRes, teamRes, seasonRes, reviewRes] = await Promise.all([
      supabase.from("clubs").select("name, short_name, color, logo_url").eq("id", clubId).maybeSingle(),
      session.role === "coach" && coachTeamId
        ? supabase.from("teams").select("name, season:seasons(name)").eq("id", coachTeamId).maybeSingle()
        : Promise.resolve({ data: null }),
      session.role !== "coach"
        ? supabase.from("seasons").select("name").eq("club_id", clubId).eq("is_current", true).maybeSingle()
        : Promise.resolve({ data: null }),
      // Club admins: orders their coaches sent that wait for club approval (badge on "Team orders").
      session.role === "club_admin"
        ? supabase.from("team_orders").select("id", { count: "exact", head: true }).eq("club_id", session.clubId).eq("status", "club_review")
        : Promise.resolve({ count: 0 }),
    ]);
    const waiting = (reviewRes as { count: number | null }).count ?? 0;
    if (waiting) badges["/club/orders"] = waiting;
    const data = clubRes.data;
    const t = teamRes.data as unknown as { name: string; season: { name: string } | null } | null;
    const teamName: string | null = t?.name ?? null;
    const seasonName: string | null = t?.season?.name ?? (seasonRes.data as { name: string } | null)?.name ?? null;
    if (data) club = { ...data, teamName, seasonName };
  }

  if (session.role === "tgf_admin") {
    const supabase = await createClient();
    const { count } = await supabase.from("store_sale_players").select("id", { count: "exact", head: true }).eq("state", "review");
    if (count) badges["/admin/store-review"] = count;
  }

  return (
    <div className="app">
      <Sidebar role={session.role} name={session.fullName} club={club} badges={badges} />
      <main className="main"><div className="wrap">{children}</div></main>
    </div>
  );
}
