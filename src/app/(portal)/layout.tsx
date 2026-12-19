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
    if (session.role === "coach" && session.teamId) {
      const { data: team } = await supabase.from("teams").select("name").eq("id", session.teamId).maybeSingle();
      teamName = team?.name ?? null;
    }
    if (data) club = { ...data, teamName };
  }

  return (
    <div className="app">
      <Sidebar role={session.role} name={session.fullName} club={club} />
      <main className="main">{children}</main>
    </div>
  );
}
