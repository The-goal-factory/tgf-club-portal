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

export type RosterPlayer = {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: number | null;
  jersey_size: string | null;
  shorts_size: string | null;
};

/** Active players of a team (RLS: the team's coach, its club admin and TGF). */
export async function listPlayers(teamId: string): Promise<RosterPlayer[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .select("id, first_name, last_name, jersey_number, jersey_size, shorts_size")
    .eq("team_id", teamId)
    .eq("active", true)
    .order("jersey_number", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data ?? [];
}

/** Active players per team for the teams the signed-in user can see. */
export async function countPlayersByTeam(teamIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!teamIds.length) return m;
  const supabase = await createClient();
  const { data } = await supabase.from("players").select("team_id").eq("active", true).in("team_id", teamIds);
  for (const p of data ?? []) m.set(p.team_id, (m.get(p.team_id) ?? 0) + 1);
  return m;
}
