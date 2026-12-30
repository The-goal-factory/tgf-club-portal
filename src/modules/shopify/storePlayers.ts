import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Links store purchases to roster players (see supabase/migrations/20261230000001_store_sale_players.sql).
 *
 * For each line of a club product (club tag) that carries player details (Zepto properties):
 *  1. Team: the "Team" property when present; else a "team:<name>" product tag; else, when the
 *     club has a single team, that team.
 *  2. Player: the active player with that jersey number in that team. Without a team, the number
 *     is looked up in every team of the club and used only if it is unique there.
 *  3. Name (optional in Zepto): when typed, it must share a word with the player's name; when it
 *     does not, the line goes to review instead of being linked to the wrong child.
 * Anything not certain goes to review for TGF. Lines without player details (a hat, socks) are
 * not player items and are skipped. Manual decisions are kept when the order syncs again.
 */

export type StoreLine = {
  id: string;
  title: string;
  quantity: number;
  customAttributes: { key: string; value: string | null }[];
  product: { id: string; tags: string[] } | null;
};

type Team = { id: string; name: string };
type Player = { id: string; team_id: string; first_name: string; last_name: string; jersey_number: number | null };
type ClubRoster = { teams: Team[]; players: Player[] };

/** "_Name (optional)" → "name"; "_Home Jersey Number " → "home jersey number". */
const normKey = (k: string) => k.replace(/^_+/, "").replace(/\(optional\)/i, "").trim().toLowerCase().replace(/\s+/g, " ");
const normText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type PlayerDetails = { number: string | null; name: string | null; team: string | null; sizes: string | null };

/** Reads number, name, team and sizes from the line properties (Zepto). Pure: exported for tests. */
export function playerDetails(attrs: { key: string; value: string | null }[]): PlayerDetails {
  const props = attrs
    .filter((a) => !a.key.startsWith("__") && a.value != null && String(a.value).trim() !== "")
    .map((a) => ({ k: normKey(a.key), v: String(a.value).trim() }));
  const numbers = props.filter((p) => /\bnumber\b|\bdorsal\b|^#$/.test(p.k) && !/phone/.test(p.k) && /\d/.test(p.v));
  const number = (numbers.find((p) => /home/.test(p.k)) ?? numbers[0])?.v.match(/\d+/)?.[0] ?? null;
  const name =
    props.find((p) => ["player full name", "player name", "full name", "name", "name on back", "jersey name", "nombre"].includes(p.k))?.v ?? null;
  const team = props.find((p) => ["team", "player team", "equipo", "squad"].includes(p.k))?.v ?? null;
  const sizes =
    props
      .filter((p) => /\bsize\b|\btalla\b/.test(p.k))
      .map((p) => `${p.k.replace(/\bsize\b/, "").trim() || "size"}: ${p.v}`)
      .join(" · ") || null;
  return { number, name, team, sizes };
}

const shareWord = (typed: string, p: Player) => {
  const a = new Set(normText(typed).split(" ").filter((w) => w.length >= 3));
  const b = normText(`${p.first_name} ${p.last_name}`).split(" ").filter((w) => w.length >= 3);
  return b.some((w) => a.has(w));
};

export type Match =
  | { state: "matched"; teamId: string; playerId: string; reason: null }
  | { state: "review"; teamId: string | null; playerId: null; reason: string };

/** Pure: exported for tests. */
export function matchLine(d: PlayerDetails, tags: string[], roster: ClubRoster): Match {
  const { teams, players } = roster;
  let team: Team | undefined;
  if (d.team) {
    const t = normText(d.team);
    team = teams.find((x) => normText(x.name) === t) ?? teams.find((x) => normText(x.name).includes(t) || t.includes(normText(x.name)));
    if (!team) return { state: "review", teamId: null, playerId: null, reason: `Team "${d.team}" is not a team of this club` };
  } else {
    const tag = tags.map((x) => x.trim().toLowerCase()).find((x) => x.startsWith("team:"));
    if (tag) team = teams.find((x) => normText(x.name).replace(/ /g, "-") === tag.slice(5).trim());
    if (!team && teams.length === 1) team = teams[0];
  }

  if (!d.number) return { state: "review", teamId: team?.id ?? null, playerId: null, reason: "No jersey number on the item" };
  const n = Number(d.number);
  const pool = players.filter((p) => p.jersey_number === n && (!team || p.team_id === team.id));
  if (pool.length === 0) {
    return { state: "review", teamId: team?.id ?? null, playerId: null, reason: `No player #${n} on the ${team ? team.name : "club"} roster` };
  }
  if (pool.length > 1) {
    return { state: "review", teamId: null, playerId: null, reason: `#${n} is used in ${pool.length} teams: pick the team` };
  }
  const p = pool[0];
  if (d.name && !shareWord(d.name, p)) {
    return { state: "review", teamId: p.team_id, playerId: null, reason: `Name "${d.name}" does not match #${n} ${p.first_name} ${p.last_name}` };
  }
  return { state: "matched", teamId: p.team_id, playerId: p.id, reason: null };
}

async function loadRoster(db: SupabaseClient, clubId: string): Promise<ClubRoster> {
  const { data: season } = await db.from("seasons").select("id").eq("club_id", clubId).eq("is_current", true).maybeSingle();
  let q = db.from("teams").select("id, name").eq("club_id", clubId);
  if (season) q = q.eq("season_id", season.id);
  const { data: teams } = await q;
  const ids = (teams ?? []).map((t) => t.id as string);
  const { data: players } = ids.length
    ? await db.from("players").select("id, team_id, first_name, last_name, jersey_number").in("team_id", ids).eq("active", true)
    : { data: [] };
  return { teams: (teams ?? []) as Team[], players: (players ?? []) as Player[] };
}

/** Rewrites the player rows of one store order. Call after the order row is saved. */
export async function savePlayerLines(
  db: SupabaseClient,
  order: {
    id: string;
    name: string;
    createdAt: string;
    cancelledAt: string | null;
    lineItems: { nodes: StoreLine[] };
    refunds: { refundLineItems: { nodes: { lineItem: { id: string }; quantity: number }[] } }[];
  },
  financialStatus: string,
  clubsByTag: Map<string, string>,
  rosters: Map<string, ClubRoster> = new Map(),
): Promise<number> {
  const refunded = new Map<string, number>();
  for (const r of order.refunds) for (const rl of r.refundLineItems.nodes) refunded.set(rl.lineItem.id, (refunded.get(rl.lineItem.id) ?? 0) + rl.quantity);

  const { data: existing } = await db
    .from("store_sale_players")
    .select("line_id, team_id, player_id, state, matched_by, assigned_by, assigned_at")
    .eq("shopify_order_id", order.id);
  const kept = new Map((existing ?? []).filter((e) => e.matched_by === "manual" || e.state === "dismissed").map((e) => [e.line_id as string, e]));

  const rows: Record<string, unknown>[] = [];
  if (!order.cancelledAt) {
    for (const line of order.lineItems.nodes) {
      const clubId = line.product?.tags.map((t) => clubsByTag.get(t.trim().toLowerCase())).find(Boolean);
      if (!clubId) continue;
      const d = playerDetails(line.customAttributes ?? []);
      if (!d.number && !d.name && !d.team) continue; // not a player item
      const qty = Math.max(line.quantity - (refunded.get(line.id) ?? 0), 0);
      if (qty === 0) continue;
      if (!rosters.has(clubId)) rosters.set(clubId, await loadRoster(db, clubId));
      const m = matchLine(d, line.product?.tags ?? [], rosters.get(clubId)!);
      const manual = kept.get(line.id);
      rows.push({
        shopify_order_id: order.id,
        order_name: order.name,
        line_id: line.id,
        club_id: clubId,
        team_id: manual ? manual.team_id : m.teamId,
        player_id: manual ? manual.player_id : m.playerId,
        product_title: line.title,
        quantity: qty,
        number_text: d.number,
        name_text: d.name,
        team_text: d.team,
        sizes: d.sizes,
        state: manual ? manual.state : m.state,
        reason: manual ? null : m.reason,
        matched_by: manual ? manual.matched_by : m.state === "matched" ? "auto" : null,
        assigned_by: manual?.assigned_by ?? null,
        assigned_at: manual?.assigned_at ?? null,
        financial_status: financialStatus,
        ordered_at: order.createdAt,
        updated_at: new Date().toISOString(),
      });
    }
  }

  const lineIds = rows.map((r) => r.line_id as string);
  const del = db.from("store_sale_players").delete().eq("shopify_order_id", order.id);
  const { error: delError } = lineIds.length ? await del.not("line_id", "in", `(${lineIds.map((x) => `"${x}"`).join(",")})`) : await del;
  if (delError) throw delError;
  if (rows.length) {
    const { error } = await db.from("store_sale_players").upsert(rows, { onConflict: "shopify_order_id,line_id" });
    if (error) throw error;
  }
  return rows.length;
}
