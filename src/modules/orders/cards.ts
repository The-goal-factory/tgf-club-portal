import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Extra data for order cards/rows in the redesign: a product photo per order (the home jersey
 * when there is one), how many players it covers and the club's catalog photos.
 */
export type OrderExtra = { image: string | null; players: number };

export async function orderExtras(orderIds: string[]): Promise<Map<string, OrderExtra>> {
  const out = new Map<string, OrderExtra>();
  if (!orderIds.length) return out;
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_order_lines")
    .select("team_order_id, player_id, item:club_catalog_items(uniform_type, product:products(image_url))")
    .in("team_order_id", orderIds);
  const rows = (data ?? []) as unknown as {
    team_order_id: string;
    player_id: string | null;
    item: { uniform_type: string | null; product: { image_url: string | null } | null } | null;
  }[];
  for (const id of orderIds) {
    const mine = rows.filter((r) => r.team_order_id === id);
    const withImg = mine.filter((r) => r.item?.product?.image_url);
    const home = withImg.find((r) => r.item?.uniform_type === "home") ?? withImg[0];
    out.set(id, {
      image: home?.item?.product?.image_url ?? null,
      players: new Set(mine.filter((r) => r.player_id).map((r) => r.player_id)).size,
    });
  }
  return out;
}

/** Active catalog of a club with photos (for "Club products" previews). */
export async function catalogPreview(clubId: string): Promise<{ count: number; images: string[] }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_catalog_items")
    .select("product:products(image_url)")
    .eq("club_id", clubId)
    .eq("active", true);
  const rows = (data ?? []) as unknown as { product: { image_url: string | null } | null }[];
  return { count: rows.length, images: rows.map((r) => r.product?.image_url).filter((u): u is string => !!u) };
}
