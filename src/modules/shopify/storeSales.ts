import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shopifyGraphQL } from "./client";
import { savePlayerLines } from "./storePlayers";

/**
 * Store sales by club: how much of a Shopify store order belongs to each club.
 *
 * Only line items whose product carries a club's tag (clubs.shopify_tag, e.g. "club:inter-detroit",
 * compared without case) count for that club. TGF's own items (socks, accessories) count for no club.
 * A line counts at the price paid: its original total minus every discount allocated to it
 * (line and order discounts), before tax and shipping, minus what was refunded on it.
 * A cancelled order counts 0. Orders created from a portal team order (they carry the
 * portal_order_id attribute) are team orders, never store sales.
 *
 * Writes go through the service role (webhooks and the TGF backfill); see
 * supabase/migrations/20261228000001_store_sales_by_club.sql.
 */

type Money = { shopMoney: { amount: string } };
type OrderNode = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  totalPriceSet: Money;
  customAttributes: { key: string; value: string | null }[];
  lineItems: {
    nodes: {
      id: string;
      title: string;
      quantity: number;
      customAttributes: { key: string; value: string | null }[];
      originalTotalSet: Money;
      discountAllocations: { allocatedAmountSet: Money }[];
      product: { id: string; tags: string[] } | null;
    }[];
  };
  refunds: { refundLineItems: { nodes: { lineItem: { id: string }; quantity: number; subtotalSet: Money }[] } }[];
};

const ORDER_FIELDS = /* GraphQL */ `
  id name createdAt updatedAt cancelledAt displayFinancialStatus displayFulfillmentStatus
  totalPriceSet { shopMoney { amount } }
  customAttributes { key value }
  lineItems(first: 100) {
    nodes {
      id title quantity
      customAttributes { key value }
      originalTotalSet { shopMoney { amount } }
      discountAllocations { allocatedAmountSet { shopMoney { amount } } }
      product { id tags }
    }
  }
  refunds { refundLineItems(first: 100) { nodes { lineItem { id } quantity subtotalSet { shopMoney { amount } } } } }
`;

const QUERY_ORDER = /* GraphQL */ `query StoreSaleOrder($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`;

const QUERY_ORDERS = /* GraphQL */ `
  query StoreSaleOrders($first: Int!, $after: String, $query: String) {
    orders(first: $first, after: $after, query: $query, sortKey: CREATED_AT) {
      nodes { ${ORDER_FIELDS} }
      pageInfo { hasNextPage endCursor }
    }
  }`;

/** Shopify's display status in the lower-case values the portal stores (paid, refunded…). */
const financialStatus = (s: string | null) => (s ?? "pending").toLowerCase();

const n = (m: Money | undefined) => Number(m?.shopMoney.amount ?? 0);
const round2 = (x: number) => Math.round(x * 100) / 100;

export type ClubShare = { clubId: string; amount: number; items: number };

/** Per-club amounts of one order. Pure: exported for tests. */
export function clubShares(order: OrderNode, clubsByTag: Map<string, string>): ClubShare[] {
  if (order.cancelledAt) return [];
  const refundedByLine = new Map<string, { amount: number; qty: number }>();
  for (const r of order.refunds) {
    for (const rl of r.refundLineItems.nodes) {
      const cur = refundedByLine.get(rl.lineItem.id) ?? { amount: 0, qty: 0 };
      cur.amount += n(rl.subtotalSet);
      cur.qty += rl.quantity;
      refundedByLine.set(rl.lineItem.id, cur);
    }
  }
  const shares = new Map<string, ClubShare>();
  for (const line of order.lineItems.nodes) {
    const clubId = line.product?.tags.map((t) => clubsByTag.get(t.trim().toLowerCase())).find(Boolean);
    if (!clubId) continue;
    const paid = n(line.originalTotalSet) - line.discountAllocations.reduce((s, d) => s + n(d.allocatedAmountSet), 0);
    const refund = refundedByLine.get(line.id) ?? { amount: 0, qty: 0 };
    const share = shares.get(clubId) ?? { clubId, amount: 0, items: 0 };
    share.amount += Math.max(paid - refund.amount, 0);
    share.items += Math.max(line.quantity - refund.qty, 0);
    shares.set(clubId, share);
  }
  return [...shares.values()].map((s) => ({ ...s, amount: round2(s.amount) })).filter((s) => s.amount > 0 || s.items > 0);
}

async function clubTags(db: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await db.from("clubs").select("id, shopify_tag").not("shopify_tag", "is", null);
  if (error) throw error;
  return new Map((data ?? []).map((c) => [String(c.shopify_tag).trim().toLowerCase(), c.id as string]));
}

const isTeamOrder = (o: OrderNode) => o.customAttributes.some((a) => a.key === "portal_order_id");

/** Saves one store order and rewrites its per-club rows. Returns what happened. */
async function saveOrder(
  db: SupabaseClient,
  order: OrderNode,
  tags: Map<string, string>,
  rosters?: Parameters<typeof savePlayerLines>[4],
): Promise<string> {
  if (isTeamOrder(order)) return "team_order";
  const shares = clubShares(order, tags);
  const status = financialStatus(order.displayFinancialStatus);
  // The order goes to its main club (largest share) for the order list; amounts come from the rows.
  const mainClub = [...shares].sort((a, b) => b.amount - a.amount)[0]?.clubId ?? null;

  const { error: upsertError } = await db.from("individual_orders").upsert(
    {
      shopify_order_id: order.id,
      club_id: mainClub,
      order_name: order.name,
      // The buyer's email is protected customer data (level 2): not available on the Basic plan.
      customer_email: null,
      total: n(order.totalPriceSet),
      financial_status: status,
      fulfillment_status: order.displayFulfillmentStatus?.toLowerCase() ?? null,
      created_at: order.createdAt,
      shopify_updated_at: order.updatedAt,
    },
    { onConflict: "shopify_order_id" },
  );
  if (upsertError) throw upsertError;

  const { error: delError } = await db.from("individual_order_clubs").delete().eq("shopify_order_id", order.id);
  if (delError) throw delError;
  if (shares.length) {
    const { error } = await db.from("individual_order_clubs").insert(
      shares.map((s) => ({
        shopify_order_id: order.id,
        club_id: s.clubId,
        amount: s.amount,
        items: s.items,
        financial_status: status,
        ordered_at: order.createdAt,
      })),
    );
    if (error) throw error;
  }
  // Which roster player each club item is for (Zepto number / name / team).
  await savePlayerLines(db, order, status, tags, rosters);
  return shares.length ? "club_sale" : "no_club_products";
}

/** Webhook path: re-reads the order from Shopify (always current) and saves it. */
export async function syncStoreOrder(db: SupabaseClient, orderGid: string): Promise<string> {
  const data = await shopifyGraphQL<{ order: OrderNode | null }>(QUERY_ORDER, { id: orderGid });
  if (!data.order) return "order_not_found";
  return saveOrder(db, data.order, await clubTags(db));
}

/** TGF backfill: every store order created on or after `since` (YYYY-MM-DD). */
export async function importStoreSales(db: SupabaseClient, since: string): Promise<{ orders: number; clubSales: number }> {
  const tags = await clubTags(db);
  const rosters: Parameters<typeof savePlayerLines>[4] = new Map();
  let after: string | null = null;
  let orders = 0;
  let clubSales = 0;
  for (let page = 0; page < 100; page++) {
    const data: { orders: { nodes: OrderNode[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await shopifyGraphQL(QUERY_ORDERS, { first: 50, after, query: `created_at:>='${since}'` });
    for (const o of data.orders.nodes) {
      orders++;
      if ((await saveOrder(db, o, tags, rosters)) === "club_sale") clubSales++;
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    after = data.orders.pageInfo.endCursor;
  }
  return { orders, clubSales };
}
