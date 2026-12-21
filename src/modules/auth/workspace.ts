import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole, type SessionContext } from "@/modules/auth/session";

/**
 * The team a user works on in the coach screens (roster, orders, products).
 *
 * - Coach: always their own team, from the session.
 * - Club admin: any team of their club. The chosen team is kept in a cookie and switched with
 *   /coach/switch?team=<id>. When an order id is given, the order's own team is used instead,
 *   so a club admin can open and edit any order of their club.
 *
 * The database checks the same thing again (RLS: can_see_team lets club admins see every team
 * of their club), so a forged cookie or form value cannot reach another club.
 */

export const TEAM_COOKIE = "tgf_team";

export type TeamOption = { id: string; name: string; clubId: string };

export type Workspace = {
  session: SessionContext;
  teamId: string;
  clubId: string;
  isClubAdmin: boolean;
  teams: TeamOption[];
};

/** Teams of the clubs this club admin manages, ordered by name. */
export async function adminTeams(session: SessionContext): Promise<TeamOption[]> {
  const clubIds = session.memberships.filter((m) => m.role === "club_admin").map((m) => m.club_id);
  if (!clubIds.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("teams").select("id, name, club_id").in("club_id", clubIds).order("name");
  return (data ?? []).map((t) => ({ id: t.id as string, name: t.name as string, clubId: t.club_id as string }));
}

async function orderTeam(orderId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("team_orders").select("team_id").eq("id", orderId).maybeSingle();
  return (data?.team_id as string | undefined) ?? null;
}

/** For coach pages and actions. Pass the order id when working on a specific order.
 *  Coaches without a team get an empty teamId (pages show a message). */
export async function requireWorkspace(orderId?: string): Promise<Workspace> {
  const session = await requireRole("coach", "club_admin");

  if (session.role === "coach") {
    // An empty team id means "not assigned yet": pages show a message, actions send to /coach.
    return { session, teamId: session.teamId ?? "", clubId: session.clubId ?? "", isClubAdmin: false, teams: [] };
  }

  const teams = await adminTeams(session);
  if (!teams.length) redirect("/club/teams");

  let team: TeamOption | undefined;
  if (orderId) {
    const id = await orderTeam(orderId);
    team = teams.find((t) => t.id === id);
  }
  if (!team) {
    const chosen = (await cookies()).get(TEAM_COOKIE)?.value;
    team = teams.find((t) => t.id === chosen) ?? teams[0];
  }
  return { session, teamId: team.id, clubId: team.clubId, isClubAdmin: true, teams };
}
