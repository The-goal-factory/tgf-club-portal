import { redirect } from "next/navigation";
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
  if (session.role !== "tgf_admin" && session.clubId) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("clubs")
      .select("name, short_name, color, logo_url")
      .eq("id", session.clubId)
      .maybeSingle();
    let teamName: string | null = null;
    let seasonName: string | null = null;
    if (session.role === "coach" && session.teamId) {
      const { data: team } = await supabase.from("teams").select("name, season:seasons(name)").eq("id", session.teamId).maybeSingle();
      const t = team as unknown as { name: string; season: { name: string } | null } | null;
      teamName = t?.name ?? null;
      seasonName = t?.season?.name ?? null;
    } else {
      const { data: season } = await supabase.from("seasons").select("name").eq("club_id", session.clubId).eq("is_current", true).maybeSingle();
      seasonName = season?.name ?? null;
    }
    if (data) club = { ...data, teamName, seasonName };
  }

  return (
    <div className="app">
      <Sidebar role={session.role} name={session.fullName} club={club} />
      <main className="main"><div className="wrap">{children}</div></main>
    </div>
  );
}
