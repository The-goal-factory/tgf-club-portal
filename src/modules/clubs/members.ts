import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { InvitationRow } from "@/modules/auth/invitations";

export type CoachRow = {
  team_id: string | null;
  profile: { full_name: string | null; email: string } | null;
};

/** Coaches of a club with their team. Row level security limits this to club admins and TGF. */
export async function listCoaches(clubId: string): Promise<CoachRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select("team_id, profile:profiles(full_name, email)")
    .eq("club_id", clubId)
    .eq("role", "coach");
  if (error) throw error;
  return (data ?? []) as unknown as CoachRow[];
}

/** Invitations of a club, newest first. */
export async function listInvitations(clubId: string): Promise<InvitationRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invitations")
    .select("id, email, full_name, role, team_id, expires_at, accepted_at, created_at")
    .eq("club_id", clubId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as InvitationRow[];
}

export function invitationStatus(i: InvitationRow): "Active" | "Pending" | "Expired" {
  if (i.accepted_at) return "Active";
  return new Date(i.expires_at) > new Date() ? "Pending" : "Expired";
}
