import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Club = {
  id: string;
  name: string;
  slug: string;
  short_name: string | null;
  color: string | null;
  logo_url: string | null;
  shopify_tag: string | null;
  contact_email: string | null;
  status?: string;
  personalization_fee?: number;
};

export type Team = {
  id: string;
  club_id: string;
  name: string;
  age_group: string | null;
  season: { name: string } | null;
};

/** Clubs the signed-in user may see (row level security does the filtering). */
export async function listClubs(): Promise<Club[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clubs")
    .select("id, name, slug, short_name, color, logo_url, shopify_tag, contact_email")
    .order("name");
  if (error) throw error;
  return data ?? [];
}

export async function getClub(id: string): Promise<Club | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("clubs")
    .select("id, name, slug, short_name, color, logo_url, shopify_tag, contact_email, status, personalization_fee")
    .eq("id", id)
    .maybeSingle();
  return data;
}

export async function listTeams(clubId?: string): Promise<Team[]> {
  const supabase = await createClient();
  let q = supabase.from("teams").select("id, club_id, name, age_group, season:seasons(name)").order("name");
  if (clubId) q = q.eq("club_id", clubId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Team[];
}

export async function getTeam(id: string): Promise<Team | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("teams")
    .select("id, club_id, name, age_group, season:seasons(name)")
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as Team) ?? null;
}

export async function countPlayers(teamId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("team_id", teamId)
    .eq("active", true);
  return count ?? 0;
}
