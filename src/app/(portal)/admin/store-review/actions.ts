"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { createClient } from "@/lib/supabase/server";

/** TGF links a store purchase to a roster player by hand (kept on later syncs, logged). */
export async function assignStoreSaleAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const saleId = String(formData.get("saleId") ?? "");
  const playerId = String(formData.get("playerId") ?? "");
  if (!saleId || !playerId) redirect("/admin/store-review?error=" + encodeURIComponent("Pick a player"));
  const supabase = await createClient();
  const [{ data: sale }, { data: player }] = await Promise.all([
    supabase.from("store_sale_players").select("id, club_id, player_id").eq("id", saleId).single(),
    supabase.from("players").select("id, team_id, team:teams(club_id)").eq("id", playerId).single(),
  ]);
  const playerClub = (player?.team as unknown as { club_id: string } | null)?.club_id;
  if (!sale || !player || playerClub !== sale.club_id) redirect("/admin/store-review?error=" + encodeURIComponent("That player is not in this club"));
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("store_sale_players")
    .update({ player_id: player.id, team_id: player.team_id, state: "matched", matched_by: "manual", reason: null, assigned_by: session.userId, assigned_at: now })
    .eq("id", saleId);
  if (error) redirect("/admin/store-review?error=" + encodeURIComponent(error.message));
  await supabase.from("store_sale_player_changes").insert({ sale_id: saleId, action: "assign", from_player_id: sale.player_id, to_player_id: player.id, changed_by: session.userId });
  redirect("/admin/store-review?ok=store_assigned");
}

/** Not a player item (a gift, a team-wide item): leave it out of the player count. */
export async function dismissStoreSaleAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const saleId = String(formData.get("saleId") ?? "");
  const supabase = await createClient();
  const { data: sale } = await supabase.from("store_sale_players").select("id, player_id").eq("id", saleId).single();
  if (!sale) redirect("/admin/store-review?error=" + encodeURIComponent("Purchase not found"));
  await supabase
    .from("store_sale_players")
    .update({ state: "dismissed", player_id: null, matched_by: "manual", reason: null, assigned_by: session.userId, assigned_at: new Date().toISOString() })
    .eq("id", saleId);
  await supabase.from("store_sale_player_changes").insert({ sale_id: saleId, action: "dismiss", from_player_id: sale.player_id, to_player_id: null, changed_by: session.userId });
  redirect("/admin/store-review?ok=store_dismissed");
}
