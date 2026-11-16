import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shopifyGraphQL, variantGid } from "./client";

/**
 * Creates the Shopify draft order for an approved team order.
 *  - Every line uses the real product variant with `priceOverride` = the club price frozen on the
 *    order line, so the invoice shows the club price (no "discount" line).
 *  - Before creating anything, every variant is checked against Shopify. If any line points to a
 *    variant that no longer exists (or was removed locally), nothing is created and the failing
 *    lines are returned so TGF can fix them.
 * Callers must check the TGF role first (see app/(portal)/admin/orders/actions.ts).
 */

export type LineFailure = {
  lineId: string;
  playerName: string;
  product: string;
  size: string | null;
  reason: "no_variant" | "variant_removed" | "missing_in_shopify";
};

export type DraftOrderResult =
  | { ok: true; draftOrderId: string; invoiceUrl: string; invoiceSent: boolean }
  | { ok: false; failures: LineFailure[] }
  | { ok: false; error: string };

type LineRow = {
  id: string;
  player_name: string;
  jersey_number: number | null;
  quantity: number;
  unit_price: number;
  variant: {
    shopify_variant_id: number | null;
    size: string | null;
    deleted_at: string | null;
    product: { title: string } | null;
  } | null;
};

const MUTATION_CREATE = /* GraphQL */ `
  mutation CreateTeamDraft($input: DraftOrderInput!) {
    draftOrderCreate(input: $input) {
      draftOrder { id invoiceUrl }
      userErrors { field message }
    }
  }`;

const MUTATION_SEND_INVOICE = /* GraphQL */ `
  mutation SendTeamInvoice($id: ID!) {
    draftOrderInvoiceSend(id: $id) {
      draftOrder { id invoiceSentAt }
      userErrors { field message }
    }
  }`;

const QUERY_VARIANTS = /* GraphQL */ `
  query CheckVariants($ids: [ID!]!) {
    nodes(ids: $ids) { ... on ProductVariant { id } }
  }`;

/** Returns the Shopify variant gids that no longer exist. Queried in chunks of 100 (API limit). */
async function findMissingVariants(gids: string[]): Promise<Set<string>> {
  const missing = new Set<string>();
  for (let i = 0; i < gids.length; i += 100) {
    const chunk = gids.slice(i, i + 100);
    const data = await shopifyGraphQL<{ nodes: ({ id: string } | null)[] }>(QUERY_VARIANTS, { ids: chunk });
    data.nodes.forEach((node, idx) => {
      if (!node?.id) missing.add(chunk[idx]);
    });
  }
  return missing;
}

export async function createDraftOrderForTeamOrder(
  supabase: SupabaseClient,
  orderId: string,
  opts: { sendInvoice: boolean; currencyCode?: string },
): Promise<DraftOrderResult> {
  const { data: order, error: orderError } = await supabase
    .from("team_orders")
    .select("id, order_number, title, contact_email, notes, club:clubs(shopify_tag)")
    .eq("id", orderId)
    .single();
  if (orderError || !order) return { ok: false, error: "Order not found" };

  const { data: rows, error: linesError } = await supabase
    .from("team_order_lines")
    .select("id, player_name, jersey_number, quantity, unit_price, variant:product_variants(shopify_variant_id, size, deleted_at, product:products(title))")
    .eq("team_order_id", orderId);
  if (linesError) return { ok: false, error: linesError.message };
  const lines = (rows ?? []) as unknown as LineRow[];
  if (!lines.length) return { ok: false, error: "The order has no lines" };

  // 1. Local checks
  const failures: LineFailure[] = [];
  const describe = (l: LineRow) => ({
    lineId: l.id,
    playerName: l.player_name,
    product: l.variant?.product?.title ?? "Unknown product",
    size: l.variant?.size ?? null,
  });
  for (const l of lines) {
    if (!l.variant?.shopify_variant_id) failures.push({ ...describe(l), reason: "no_variant" });
    else if (l.variant.deleted_at) failures.push({ ...describe(l), reason: "variant_removed" });
  }

  // 2. Shopify check (only for lines that passed the local check)
  const valid = lines.filter((l) => l.variant?.shopify_variant_id && !l.variant.deleted_at);
  const missing = await findMissingVariants([...new Set(valid.map((l) => variantGid(l.variant!.shopify_variant_id!)))]);
  for (const l of valid) {
    if (missing.has(variantGid(l.variant!.shopify_variant_id!))) failures.push({ ...describe(l), reason: "missing_in_shopify" });
  }
  if (failures.length) return { ok: false, failures };

  // 3. Group by variant + frozen club price, so the invoice stays readable (e.g. "Home Jersey YL × 6").
  const currencyCode = opts.currencyCode ?? "USD";
  const groups = new Map<string, { variantId: string; quantity: number; price: number }>();
  for (const l of lines) {
    const variantId = variantGid(l.variant!.shopify_variant_id!);
    const key = `${variantId}|${Number(l.unit_price).toFixed(2)}`;
    const g = groups.get(key) ?? { variantId, quantity: 0, price: Number(l.unit_price) };
    g.quantity += l.quantity;
    groups.set(key, g);
  }

  const orderRef = `TGF-${order.order_number}`;
  const clubTag = (order.club as unknown as { shopify_tag: string | null } | null)?.shopify_tag;
  const input = {
    email: order.contact_email ?? undefined,
    note: `${orderRef} · ${order.title}. Player detail is in the TGF Club Portal.`,
    tags: ["team-order", orderRef, ...(clubTag ? [clubTag] : [])],
    customAttributes: [
      { key: "portal_order_id", value: order.id },
      { key: "portal_order_number", value: orderRef },
    ],
    lineItems: [...groups.values()].map((g) => ({
      variantId: g.variantId,
      quantity: g.quantity,
      priceOverride: { amount: g.price.toFixed(2), currencyCode },
    })),
  };

  const created = await shopifyGraphQL<{
    draftOrderCreate: { draftOrder: { id: string; invoiceUrl: string } | null; userErrors: { field: string[]; message: string }[] };
  }>(MUTATION_CREATE, { input });
  const { draftOrder, userErrors } = created.draftOrderCreate;
  if (userErrors.length || !draftOrder) {
    return { ok: false, error: userErrors.map((e) => e.message).join("; ") || "Draft order was not created" };
  }

  let invoiceSent = false;
  if (opts.sendInvoice) {
    const sent = await shopifyGraphQL<{ draftOrderInvoiceSend: { userErrors: { message: string }[] } }>(
      MUTATION_SEND_INVOICE,
      { id: draftOrder.id },
    );
    invoiceSent = sent.draftOrderInvoiceSend.userErrors.length === 0;
  }

  return { ok: true, draftOrderId: draftOrder.id, invoiceUrl: draftOrder.invoiceUrl, invoiceSent };
}
