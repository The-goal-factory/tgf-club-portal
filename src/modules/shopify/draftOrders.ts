import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shopifyGraphQL, variantGid } from "./client";
import { transactionFeePercent } from "./fee";

/**
 * Creates the Shopify draft order (invoice) for an approved team order. Works on the Basic plan:
 * a draft order and its invoice email are core Shopify, no app plan needed.
 *  - The invoice is the products at the club price frozen on the order lines, plus a
 *    "Transaction fee" line (TRANSACTION_FEE_PERCENT of the products, always charged).
 *    No shipping and no taxes in this flow (taxExempt, no shipping line), as agreed with TGF.
 *  - A line whose size is linked to a Shopify variant uses that variant with priceOverride; any
 *    other line goes in as a custom item ("Home Jersey · AM"). So the invoice works before the
 *    catalog is linked, and linked variants keep Shopify's stock and reports right.
 *  - The invoice goes to the club admin (the person who pays), or to the order's contact email
 *    when the club has no club admin.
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
  | { ok: true; draftOrderId: string; invoiceUrl: string; invoiceSent: boolean; fee: number; email: string | null }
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
  mutation SendTeamInvoice($id: ID!, $email: EmailInput) {
    draftOrderInvoiceSend(id: $id, email: $email) {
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

/** Email of the club admin who pays (oldest club admin of the club), if any. */
async function clubAdminEmail(supabase: SupabaseClient, clubId: string): Promise<string | null> {
  const { data } = await supabase
    .from("memberships")
    .select("created_at, profile:profiles(email)")
    .eq("club_id", clubId)
    .eq("role", "club_admin")
    .order("created_at", { ascending: true })
    .limit(1);
  const row = (data ?? [])[0] as unknown as { profile: { email: string | null } | null } | undefined;
  return row?.profile?.email ?? null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export async function createDraftOrderForTeamOrder(
  supabase: SupabaseClient,
  orderId: string,
  opts: { sendInvoice: boolean; currencyCode?: string },
): Promise<DraftOrderResult> {
  const { data: order, error: orderError } = await supabase
    .from("team_orders")
    .select("id, order_number, title, contact_email, club_id, club:clubs(name, shopify_tag)")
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

  // 1. Linked variants must still exist in Shopify; unlinked lines go in as custom items.
  const linked = lines.filter((l) => l.variant?.shopify_variant_id && !l.variant.deleted_at);
  const missing = await findMissingVariants([...new Set(linked.map((l) => variantGid(l.variant!.shopify_variant_id!)))]);
  const failures: LineFailure[] = linked
    .filter((l) => missing.has(variantGid(l.variant!.shopify_variant_id!)))
    .map((l) => ({
      lineId: l.id,
      playerName: l.player_name,
      product: l.variant?.product?.title ?? "Unknown product",
      size: l.variant?.size ?? null,
      reason: "missing_in_shopify" as const,
    }));
  if (failures.length) return { ok: false, failures };

  // 2. Group by product + size + frozen club price, so the invoice stays readable ("Home Jersey · YL × 6").
  const currencyCode = opts.currencyCode ?? "USD";
  type Group = { variantId: string | null; title: string; quantity: number; price: number };
  const groups = new Map<string, Group>();
  for (const l of lines) {
    const price = Number(l.unit_price);
    const variantId = l.variant?.shopify_variant_id && !l.variant.deleted_at ? variantGid(l.variant.shopify_variant_id) : null;
    const title = [l.variant?.product?.title ?? "Team item", l.variant?.size].filter(Boolean).join(" · ");
    const key = `${variantId ?? title}|${price.toFixed(2)}`;
    const g = groups.get(key) ?? { variantId, title, quantity: 0, price };
    g.quantity += l.quantity;
    groups.set(key, g);
  }
  const subtotal = round2([...groups.values()].reduce((s, g) => s + g.price * g.quantity, 0));
  if (subtotal <= 0) return { ok: false, error: "The order total is 0" };
  const feePercent = transactionFeePercent();
  const fee = round2((subtotal * feePercent) / 100);

  const orderRef = `TGF-${order.order_number}`;
  const club = order.club as unknown as { name: string; shopify_tag: string | null } | null;
  const email = (await clubAdminEmail(supabase, order.club_id as string)) ?? order.contact_email ?? undefined;
  const money = (x: number) => ({ amount: x.toFixed(2), currencyCode });
  const input = {
    email,
    note: `${orderRef} · ${club?.name ?? ""} · ${order.title}. Player detail is in the TGF Club Portal.`,
    // The club tag is NOT added: store sales count tagged products, and team orders are counted apart.
    tags: ["team-order", orderRef],
    taxExempt: true,
    customAttributes: [
      { key: "portal_order_id", value: order.id },
      { key: "portal_order_number", value: orderRef },
    ],
    lineItems: [
      ...[...groups.values()].map((g) =>
        g.variantId
          ? { variantId: g.variantId, quantity: g.quantity, priceOverride: money(g.price) }
          : { title: g.title, quantity: g.quantity, originalUnitPriceWithCurrency: money(g.price), taxable: false, requiresShipping: false },
      ),
      ...(fee > 0
        ? [{ title: `Transaction fee (${feePercent}%)`, quantity: 1, originalUnitPriceWithCurrency: money(fee), taxable: false, requiresShipping: false }]
        : []),
    ],
  };

  const created = await shopifyGraphQL<{
    draftOrderCreate: { draftOrder: { id: string; invoiceUrl: string } | null; userErrors: { field: string[]; message: string }[] };
  }>(MUTATION_CREATE, { input });
  const { draftOrder, userErrors } = created.draftOrderCreate;
  if (userErrors.length || !draftOrder) {
    return { ok: false, error: userErrors.map((e) => e.message).join("; ") || "Draft order was not created" };
  }

  let invoiceSent = false;
  if (opts.sendInvoice && email) {
    const sent = await shopifyGraphQL<{ draftOrderInvoiceSend: { userErrors: { message: string }[] } }>(MUTATION_SEND_INVOICE, {
      id: draftOrder.id,
      email: {
        to: email,
        subject: `Payment for your team order ${orderRef}`,
        customMessage: `Your order ${orderRef} (${order.title}) was approved by The Goal Factory. Production starts as soon as it is paid. The total includes a ${feePercent}% transaction fee.`,
      },
    });
    invoiceSent = sent.draftOrderInvoiceSend.userErrors.length === 0;
  }

  return { ok: true, draftOrderId: draftOrder.id, invoiceUrl: draftOrder.invoiceUrl, invoiceSent, fee, email: email ?? null };
}
