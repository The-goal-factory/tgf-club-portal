import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Purchases per club and team for the current season, and the cashback each club has earned.
 *
 * What counts toward cashback: team orders TGF has confirmed (paid or approved for production)
 * and everything after it. Orders sent but not yet approved or paid are shown as "in progress"
 * and do not count yet. Store sales (parents and fans buying the club's products in the Shopify
 * store) are counted per club from individual_order_clubs: only that club's tagged products, net
 * of discounts and refunds. They are shown apart and add to the season total; whether they also
 * earn cashback is STORE_SALES_EARN_CASHBACK (TGF's decision, off until confirmed).
 * An order belongs to the season of its team (teams are created per season), so orders placed
 * before the season starts still count for it.
 */
export const COUNTED_STATUSES = ["confirmed", "in_production", "quality_control", "shipped", "delivered"];
export const PIPELINE_STATUSES = ["club_review", "submitted", "payment_pending"];
/** Store sales statuses that count (paid, with or without a partial refund already netted). */
const STORE_COUNTED = ["paid", "partially_refunded"];
/** Whether store sales add to the cashback base. Off until TGF confirms. */
export const STORE_SALES_EARN_CASHBACK = false;

export type TeamSpend = { teamId: string; name: string; total: number; orders: number; pipeline: number };

export type ClubSpend = {
  club: {
    id: string;
    name: string;
    short_name: string | null;
    color: string | null;
    logo_url: string | null;
    shopify_tag: string | null;
  };
  season: { id: string; name: string } | null;
  cashbackPercent: number;
  /** Counted team purchases (the cashback base). */
  total: number;
  orders: number;
  /** Sent or awaiting payment: not counted yet. */
  pipeline: number;
  /** Store sales of the club's own products (net). */
  parentTotal: number;
  parentOrders: number;
  /** Team orders + store sales. */
  seasonTotal: number;
  cashback: number;
  teams: TeamSpend[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every club the signed-in user can see (RLS filters), or just one. */
export async function getClubSpend(opts: { clubId?: string } = {}): Promise<ClubSpend[]> {
  const supabase = await createClient();

  let clubsQ = supabase.from("clubs").select("id, name, short_name, color, logo_url, cashback_percent, shopify_tag").order("name");
  if (opts.clubId) clubsQ = clubsQ.eq("id", opts.clubId);
  const { data: clubs, error } = await clubsQ;
  if (error) throw error;
  if (!clubs?.length) return [];
  const ids = clubs.map((c) => c.id);

  const [{ data: seasons }, { data: teams }, { data: orders }, { data: parents }] = await Promise.all([
    supabase.from("seasons").select("id, club_id, name, starts_on, ends_on").eq("is_current", true).in("club_id", ids),
    supabase.from("teams").select("id, club_id, season_id, name").in("club_id", ids).order("name"),
    supabase.from("team_orders").select("id, club_id, team_id, season_id, status, total").in("club_id", ids),
    supabase.from("individual_order_clubs").select("club_id, amount, financial_status, ordered_at").in("club_id", ids),
  ]);

  return clubs.map((club) => {
    const season = (seasons ?? []).find((s) => s.club_id === club.id) ?? null;
    const clubTeams = (teams ?? []).filter((t) => t.club_id === club.id && (!season || t.season_id === season.id));
    const teamIds = new Set(clubTeams.map((t) => t.id));
    const inSeason = (orders ?? []).filter(
      (o) => o.club_id === club.id && (season ? o.season_id === season.id || teamIds.has(o.team_id) : true),
    );

    const teamRows: TeamSpend[] = clubTeams.map((t) => {
      const mine = inSeason.filter((o) => o.team_id === t.id);
      const counted = mine.filter((o) => COUNTED_STATUSES.includes(o.status));
      return {
        teamId: t.id,
        name: t.name,
        total: round2(counted.reduce((s, o) => s + Number(o.total ?? 0), 0)),
        orders: counted.length,
        pipeline: round2(
          mine.filter((o) => PIPELINE_STATUSES.includes(o.status)).reduce((s, o) => s + Number(o.total ?? 0), 0),
        ),
      };
    });

    const counted = inSeason.filter((o) => COUNTED_STATUSES.includes(o.status));
    const total = round2(counted.reduce((s, o) => s + Number(o.total ?? 0), 0));
    const pipeline = round2(
      inSeason.filter((o) => PIPELINE_STATUSES.includes(o.status)).reduce((s, o) => s + Number(o.total ?? 0), 0),
    );
    const paidParents = (parents ?? []).filter(
      (p) =>
        p.club_id === club.id &&
        STORE_COUNTED.includes(String(p.financial_status ?? "")) &&
        (!season?.starts_on || String(p.ordered_at) >= season.starts_on) &&
        (!season?.ends_on || String(p.ordered_at).slice(0, 10) <= season.ends_on),
    );
    const storeTotal = round2(paidParents.reduce((s, p) => s + Number(p.amount ?? 0), 0));
    const pct = Number(club.cashback_percent ?? 0);

    return {
      club: { id: club.id, name: club.name, short_name: club.short_name, color: club.color, logo_url: club.logo_url, shopify_tag: club.shopify_tag ?? null },
      season: season ? { id: season.id, name: season.name } : null,
      cashbackPercent: pct,
      total,
      orders: counted.length,
      pipeline,
      parentTotal: storeTotal,
      parentOrders: paidParents.length,
      seasonTotal: round2(total + storeTotal),
      cashback: round2(((STORE_SALES_EARN_CASHBACK ? total + storeTotal : total) * pct) / 100),
      teams: teamRows.sort((a, b) => b.total - a.total),
    };
  });
}

export async function setCashbackPercent(clubId: string, raw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const pct = Number(String(raw).replace(",", "."));
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) return { ok: false, error: "Use a cashback rate between 0 and 50%" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clubs")
    .update({ cashback_percent: Math.round(pct * 100) / 100 })
    .eq("id", clubId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not save the cashback rate" };
  return { ok: true };
}
