import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "tgf_admin" | "club_admin" | "coach";

export type Membership = {
  club_id: string;
  team_id: string | null;
  role: "club_admin" | "coach";
};

export type SessionContext = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  memberships: Membership[];
  /** The club a club admin or coach belongs to (first membership). */
  clubId: string | null;
  /** The team a coach manages (first coach membership). */
  teamId: string | null;
};

export const HOME_BY_ROLE: Record<Role, string> = {
  tgf_admin: "/admin",
  club_admin: "/club",
  coach: "/coach",
};

/** Loads the signed-in user with their role. Cached per request. Returns null when signed out
 *  or when the account has no access yet (no TGF flag and no memberships). */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("profiles").select("full_name, email, is_tgf_admin").eq("id", user.id).single(),
    supabase.from("memberships").select("club_id, team_id, role").eq("user_id", user.id),
  ]);

  const ms = (memberships ?? []) as Membership[];
  let role: Role | null = null;
  if (profile?.is_tgf_admin) role = "tgf_admin";
  else if (ms.some((m) => m.role === "club_admin")) role = "club_admin";
  else if (ms.some((m) => m.role === "coach")) role = "coach";
  if (!role) return null;

  const coach = ms.find((m) => m.role === "coach");
  return {
    userId: user.id,
    email: profile?.email ?? user.email ?? "",
    fullName: profile?.full_name ?? "",
    role,
    memberships: ms,
    clubId: ms[0]?.club_id ?? null,
    teamId: coach?.team_id ?? null,
  };
});

/** Use at the top of a page: redirects when signed out or when the role is not allowed. */
export async function requireRole(...allowed: Role[]): Promise<SessionContext> {
  const session = await getSession();
  if (!session) redirect("/login?error=no-access");
  if (allowed.length && !allowed.includes(session.role)) redirect(HOME_BY_ROLE[session.role]);
  return session;
}
