import "server-only";
import { createClient } from "@/lib/supabase/server";
import { orderProgress } from "@/modules/orders/progress";
import type { OrderStatus } from "@/modules/orders/status";

/**
 * Player status (Dec 2026, asked by Real Pelayo FC and YorkPA): who on the roster has an order and
 * who is still missing one, counted player by player, never by number of orders.
 *
 *  - A player counts once however many orders or lines include them (a repeat order does not
 *    count twice). Their status is the most advanced one: Ordered (paid, in production, shipped or
 *    delivered) > In progress (waiting for club approval, TGF review or payment) > No order.
 *  - Drafts and rejected orders do not count, nor quick orders (quantities without player names);
 *    those are only reported as a number.
 *  - Store purchases (families buying in Shopify) count too, linked by the Zepto number/name/team
 *    (modules/shopify/storePlayers.ts); a paid one counts as Ordered.
 *  - Order lines that are not linked to an active roster player (a staff item, a name typed by
 *    hand, a removed player) are listed apart as "To review", never matched by guessing.
 *  - No prices here: coaches see this page. Reads use the signed-in user's client, so row level
 *    security limits it to the teams the user can see.
 */

export type PlayerState = "ordered" | "in_progress" | "none";

export type PlayerRow = {
  id: string;
  name: string;
  number: number | null;
  sizes: { jersey: string | null; shorts: string | null; socks: string | null };
  state: PlayerState;
  orderNumber: number | null;
  orderId: string | null;
  /** Shopify store order (bought by the family), e.g. "#1945", when that is the best one. */
  storeOrder: string | null;
  step: string; // client step name, e.g. "In Production"
  eta: string; // estimated delivery, e.g. "Jan 18"
  tracking: string | null;
  items: string; // "Home Jersey ×1, Shorts ×1"
};

export type UnmatchedLine = { orderNumber: number | null; orderId: string | null; storeOrder?: string; name: string; items: string };

export type TeamStatus = {
  players: PlayerRow[];
  unmatched: UnmatchedLine[];
  summary: { players: number; ordered: number; inProgress: number; none: number };
  /** Quick orders (quantities only, no player names) are not counted per player. */
  quickOrders: number;
};

const ORDERED: OrderStatus[] = ["confirmed", "in_production", "quality_control", "shipped", "delivered"];
const IN_PROGRESS: OrderStatus[] = ["club_review", "submitted", "changes_requested", "payment_pending"];
const RANK: Record<PlayerState, number> = { ordered: 2, in_progress: 1, none: 0 };

type OrderRow = {
  id: string;
  order_number: number;
  status: OrderStatus;
  submitted_at: string | null;
  approved_at: string | null;
  production_stage: string | null;
  production_stage_at: string | null;
  estimated_delivery_date: string | null;
  tracking_number: string | null;
  lines: {
    player_id: string | null;
    player_name: string | null;
    quantity: number;
    item: { product: { title: string } | null } | null;
  }[];
};

const itemList = (m: Map<string, number>) => [...m.entries()].map(([t, q]) => `${t} ×${q}`).join(", ");

export async function teamStatus(teamId: string): Promise<TeamStatus> {
  const supabase = await createClient();
  let quickOrders = 0;
  type StoreRow = {
    player_id: string | null; state: string; reason: string | null; order_name: string | null; product_title: string;
    quantity: number; number_text: string | null; name_text: string | null; financial_status: string | null;
  };
  let storeRows: StoreRow[] = [];
  const [{ data: players }, { data: orders }] = await Promise.all([
    supabase
      .from("players")
      .select("id, first_name, last_name, jersey_number, jersey_size, shorts_size, socks_size")
      .eq("team_id", teamId)
      .eq("active", true)
      .order("jersey_number", { nullsFirst: false })
      .order("last_name"),
    supabase
      .from("team_orders")
      .select(
        "id, order_number, status, submitted_at, approved_at, production_stage, production_stage_at, estimated_delivery_date, tracking_number, lines:team_order_lines(player_id, player_name, quantity, item:club_catalog_items(product:products(title)))",
      )
      .eq("team_id", teamId)
      .in("status", [...ORDERED, ...IN_PROGRESS])
      .neq("order_type", "quick")
      .order("created_at", { ascending: true }),
    supabase
      .from("team_orders")
      .select("id", { count: "exact", head: true })
      .eq("team_id", teamId)
      .in("status", [...ORDERED, ...IN_PROGRESS])
      .eq("order_type", "quick"),
    supabase
      .from("store_sale_players")
      .select("player_id, state, reason, order_name, product_title, quantity, number_text, name_text, financial_status")
      .eq("team_id", teamId)
      .in("state", ["matched", "review"]),
  ]).then(([a, b, c, d]) => {
    quickOrders = c.count ?? 0;
    storeRows = (d.data ?? []) as StoreRow[];
    return [a, b] as const;
  });

  const roster = new Map((players ?? []).map((p) => [p.id as string, p]));
  type Best = { state: PlayerState; order: OrderRow; items: Map<string, number> };
  const best = new Map<string, Best>();
  const unmatched: UnmatchedLine[] = [];

  for (const o of (orders ?? []) as unknown as OrderRow[]) {
    const state: PlayerState = ORDERED.includes(o.status) ? "ordered" : "in_progress";
    const perPlayer = new Map<string, Map<string, number>>();
    const loose = new Map<string, Map<string, number>>();
    for (const l of o.lines ?? []) {
      const title = l.item?.product?.title ?? "Item";
      const bucket = l.player_id && roster.has(l.player_id) ? perPlayer : loose;
      const key = l.player_id && roster.has(l.player_id) ? l.player_id : (l.player_name?.trim() || "No name");
      const m = bucket.get(key) ?? new Map<string, number>();
      m.set(title, (m.get(title) ?? 0) + l.quantity);
      bucket.set(key, m);
    }
    for (const [pid, items] of perPlayer) {
      const cur = best.get(pid);
      if (!cur || RANK[state] > RANK[cur.state]) best.set(pid, { state, order: o, items });
    }
    for (const [name, items] of loose) unmatched.push({ orderNumber: o.order_number, orderId: o.id, name, items: itemList(items) });
  }

  // Store purchases (parents buying in Shopify), linked to the player by the Zepto details.
  type StoreBest = { state: PlayerState; order: string; items: Map<string, number> };
  const storeBest = new Map<string, StoreBest>();
  for (const r of storeRows) {
    if (r.state === "review" || !r.player_id || !roster.has(r.player_id)) {
      unmatched.push({
        orderNumber: null,
        orderId: null,
        storeOrder: r.order_name ?? "Store order",
        name: [r.number_text && `#${r.number_text}`, r.name_text].filter(Boolean).join(" ") || "No details",
        items: `${r.product_title} ×${r.quantity}${r.reason ? ` · ${r.reason}` : ""}`,
      });
      continue;
    }
    const paid = ["paid", "partially_refunded"].includes(String(r.financial_status ?? ""));
    const state: PlayerState = paid ? "ordered" : "in_progress";
    const cur = storeBest.get(r.player_id);
    if (!cur || RANK[state] > RANK[cur.state]) {
      storeBest.set(r.player_id, { state, order: r.order_name ?? "Store", items: new Map([[r.product_title, r.quantity]]) });
    } else if (cur.state === state) {
      cur.items.set(r.product_title, (cur.items.get(r.product_title) ?? 0) + r.quantity);
    }
  }

  const rows: PlayerRow[] = (players ?? []).map((p) => {
    const sb = storeBest.get(p.id as string);
    const tb = best.get(p.id as string);
    // A store purchase wins only when it is further along than the team order.
    if (sb && (!tb || RANK[sb.state] > RANK[tb.state])) {
      return {
        id: p.id as string,
        name: `${p.first_name} ${p.last_name}`.trim(),
        number: (p.jersey_number as number | null) ?? null,
        sizes: { jersey: p.jersey_size ?? null, shorts: p.shorts_size ?? null, socks: p.socks_size ?? null },
        state: sb.state,
        orderNumber: null,
        orderId: null,
        storeOrder: sb.order,
        step: sb.state === "ordered" ? "Bought in the store" : "Store payment pending",
        eta: "—",
        tracking: null,
        items: itemList(sb.items),
      };
    }
    const b = tb;
    const prog = b ? orderProgress(b.order) : null;
    return {
      id: p.id as string,
      name: `${p.first_name} ${p.last_name}`.trim(),
      number: (p.jersey_number as number | null) ?? null,
      sizes: { jersey: p.jersey_size ?? null, shorts: p.shorts_size ?? null, socks: p.socks_size ?? null },
      state: b?.state ?? "none",
      orderNumber: b?.order.order_number ?? null,
      orderId: b?.order.id ?? null,
      storeOrder: null,
      step: prog?.name ?? "—",
      eta: prog ? prog.eta : "—",
      tracking: b?.order.tracking_number ?? null,
      items: b ? itemList(b.items) : "",
    };
  });

  return {
    players: rows,
    unmatched,
    quickOrders,
    summary: {
      players: rows.length,
      ordered: rows.filter((r) => r.state === "ordered").length,
      inProgress: rows.filter((r) => r.state === "in_progress").length,
      none: rows.filter((r) => r.state === "none").length,
    },
  };
}

export const STATE_LABEL: Record<PlayerState, string> = {
  ordered: "Ordered",
  in_progress: "In progress",
  none: "No order",
};

export function filterRows(rows: PlayerRow[], f: string | undefined): PlayerRow[] {
  if (f === "none" || f === "in_progress" || f === "ordered") return rows.filter((r) => r.state === f);
  return rows;
}

/** CSV that opens cleanly in Excel (UTF-8 BOM, quoted cells). No prices. */
export function statusCsv(rows: PlayerRow[]): string {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Player", "Number", "Jersey", "Shorts", "Socks", "Status", "Order", "Items", "Tracking step", "Estimated delivery", "Tracking number"];
  const body = rows.map((r) =>
    [r.name, r.number ?? "", r.sizes.jersey ?? "", r.sizes.shorts ?? "", r.sizes.socks ?? "", STATE_LABEL[r.state],
      r.orderNumber ? `TGF-${r.orderNumber}` : r.storeOrder ? `Store ${r.storeOrder}` : "", r.items, r.step, r.eta, r.tracking ?? ""].map(q).join(","),
  );
  return "\uFEFF" + [head.map(q).join(","), ...body].join("\r\n");
}
