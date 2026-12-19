import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "./status";

export type OrderSummary = {
  id: string;
  team_id: string;
  order_number: number;
  title: string;
  status: OrderStatus;
  total: number;
  requested_delivery_date: string | null;
  created_at: string;
  order_type: "roster" | "quick";
  approved_at: string | null;
  production_stage: string | null;
  production_stage_at: string | null;
  estimated_delivery_date: string | null;
  team: { name: string } | null;
  club: { name: string } | null;
};

/** Orders visible to the signed-in user (filtered by row level security). */
export async function listOrders(filter: { teamId?: string; clubId?: string; status?: OrderStatus[] } = {}) {
  const supabase = await createClient();
  let q = supabase
    .from("team_orders")
    .select(
      "id, team_id, order_number, title, status, total, requested_delivery_date, created_at, order_type, approved_at, production_stage, production_stage_at, estimated_delivery_date, team:teams(name), club:clubs(name)",
    )
    .order("created_at", { ascending: false });
  if (filter.teamId) q = q.eq("team_id", filter.teamId);
  if (filter.clubId) q = q.eq("club_id", filter.clubId);
  if (filter.status?.length) q = q.in("status", filter.status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as OrderSummary[];
}
