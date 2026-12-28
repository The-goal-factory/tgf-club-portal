import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SIZE_ORDER } from "@/modules/catalog/admin";
import { buildXlsx, colName, type Cell, type Sheet } from "@/lib/xlsx";
import { canTgfMove, STATUS_LABEL, type OrderStatus } from "./status";
import { transactionFeePercent } from "@/modules/shopify/fee";

/**
 * TGF review of team orders (Phase 7): read an order with everything the factory needs,
 * move it through its statuses, and export it as the factory spreadsheet.
 * Reads and writes use the TGF user's client; row level security and the order triggers apply.
 */

export type Result = { ok: true } | { ok: false; error: string };

export type ReviewLine = {
  id: string;
  playerName: string;
  number: number | null;
  nameOnBack: string | null;
  product: string;
  version: "player" | "fan" | null;
  size: string | null;
  quantity: number;
  unitPrice: number;
  fee: number;
  notes: string | null;
};

export type ReviewOrder = {
  id: string;
  number: number;
  title: string;
  status: OrderStatus;
  total: number;
  club: string;
  team: string;
  season: string | null;
  coachName: string | null;
  coachEmail: string | null;
  requestedDeliveryDate: string | null;
  notes: string | null;
  tgfComment: string | null;
  trackingNumber: string | null;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  orderType: "roster" | "quick";
  productionStage: string | null;
  productionStageAt: string | null;
  estimatedDeliveryDate: string | null;
  personalizationFee: number;
  lines: ReviewLine[];
  history: { toStatus: OrderStatus; comment: string | null; at: string; by: string | null }[];
};

const sizeRank = (s: string | null) => {
  const i = s ? SIZE_ORDER.indexOf(s) : -1;
  return i < 0 ? 99 : i;
};

export async function getReviewOrder(orderId: string): Promise<ReviewOrder | null> {
  if (!z.string().uuid().safeParse(orderId).success) return null;
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("team_orders")
    .select(
      "id, order_number, title, status, total, contact_name, contact_email, requested_delivery_date, notes, tgf_comment, " +
        "tracking_number, created_at, submitted_at, approved_at, order_type, production_stage, production_stage_at, estimated_delivery_date, " +
        "club:clubs(name, personalization_fee), team:teams(name), season:seasons(name)",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (!o) return null;
  const order = o as unknown as {
    id: string;
    order_number: number;
    title: string;
    status: OrderStatus;
    total: number;
    contact_name: string | null;
    contact_email: string | null;
    requested_delivery_date: string | null;
    notes: string | null;
    tgf_comment: string | null;
    tracking_number: string | null;
    created_at: string;
    submitted_at: string | null;
    approved_at: string | null;
    order_type: "roster" | "quick";
    production_stage: string | null;
    production_stage_at: string | null;
    estimated_delivery_date: string | null;
    club: { name: string; personalization_fee: number } | null;
    team: { name: string } | null;
    season: { name: string } | null;
  };

  const [{ data: lines }, { data: hist }] = await Promise.all([
    supabase
      .from("team_order_lines")
      .select(
        "id, player_name, jersey_number, name_on_back, quantity, unit_price, personalization_fee, notes, " +
          "item:club_catalog_items(version, product:products(title)), variant:product_variants(size)",
      )
      .eq("team_order_id", orderId),
    supabase
      .from("order_status_history")
      .select("to_status, comment, created_at, by:profiles(full_name, email)")
      .eq("team_order_id", orderId)
      .order("created_at"),
  ]);

  type LineRow = {
    id: string;
    player_name: string;
    jersey_number: number | null;
    name_on_back: string | null;
    quantity: number;
    unit_price: number;
    personalization_fee: number;
    notes: string | null;
    item: { version: "player" | "fan" | null; product: { title: string } | null } | null;
    variant: { size: string | null } | null;
  };
  const rows = ((lines ?? []) as unknown as LineRow[]).map((l) => ({
    id: l.id,
    playerName: l.player_name,
    number: l.jersey_number,
    nameOnBack: l.name_on_back,
    product: l.item?.product?.title ?? "Product",
    version: l.item?.version ?? null,
    size: l.variant?.size ?? null,
    quantity: l.quantity,
    unitPrice: Number(l.unit_price),
    fee: Number(l.personalization_fee),
    notes: l.notes,
  }));
  rows.sort(
    (a, b) =>
      (a.number ?? 9999) - (b.number ?? 9999) ||
      a.playerName.localeCompare(b.playerName) ||
      a.product.localeCompare(b.product),
  );

  type HistRow = { to_status: OrderStatus; comment: string | null; created_at: string; by: { full_name: string | null; email: string } | null };

  return {
    id: order.id,
    number: order.order_number,
    title: order.title,
    status: order.status,
    total: Number(order.total),
    club: order.club?.name ?? "—",
    team: order.team?.name ?? "—",
    season: order.season?.name ?? null,
    coachName: order.contact_name,
    coachEmail: order.contact_email,
    requestedDeliveryDate: order.requested_delivery_date,
    notes: order.notes,
    tgfComment: order.tgf_comment,
    trackingNumber: order.tracking_number,
    createdAt: order.created_at,
    submittedAt: order.submitted_at,
    approvedAt: order.approved_at,
    orderType: order.order_type,
    productionStage: order.production_stage,
    productionStageAt: order.production_stage_at,
    estimatedDeliveryDate: order.estimated_delivery_date,
    personalizationFee: Number(order.club?.personalization_fee ?? 0),
    lines: rows,
    history: ((hist ?? []) as unknown as HistRow[]).map((h) => ({
      toStatus: h.to_status,
      comment: h.comment,
      at: h.created_at,
      by: h.by?.full_name || h.by?.email || null,
    })),
  };
}

/** Size run: pieces per product and size, in size order. */
export function sizeRun(order: ReviewOrder) {
  const products = new Map<string, { product: string; version: ReviewLine["version"]; counts: Map<string, number> }>();
  for (const l of order.lines) {
    const key = `${l.product}|${l.version ?? ""}`;
    const p = products.get(key) ?? { product: l.product, version: l.version, counts: new Map<string, number>() };
    const size = l.size ?? "No size";
    p.counts.set(size, (p.counts.get(size) ?? 0) + l.quantity);
    products.set(key, p);
  }
  const sizes = [...new Set(order.lines.map((l) => l.size ?? "No size"))].sort((a, b) => sizeRank(a) - sizeRank(b));
  return { sizes, products: [...products.values()] };
}

// ---- Status changes ------------------------------------------------------------------

const MoveSchema = z
  .object({
    orderId: z.string().uuid(),
    to: z.enum([
      "draft",
      "submitted",
      "changes_requested",
      "rejected",
      "payment_pending",
      "confirmed",
      "in_production",
      "quality_control",
      "shipped",
      "delivered",
    ]),
    comment: z.string().trim().max(1000),
    tracking: z.string().trim().max(100),
  })
  .refine((v) => !["changes_requested", "rejected"].includes(v.to) || v.comment.length >= 3, {
    message: "Tell the coach what to change (or why it was rejected)",
  });

export async function moveOrder(userId: string, raw: unknown): Promise<Result> {
  const parsed = MoveSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const v = parsed.data;
  const supabase = await createClient();

  const { data: o } = await supabase.from("team_orders").select("status").eq("id", v.orderId).maybeSingle();
  if (!o) return { ok: false, error: "Order not found" };
  const from = o.status as OrderStatus;
  if (!canTgfMove(from, v.to)) {
    return { ok: false, error: `An order that is ${STATUS_LABEL[from]} can't move to ${STATUS_LABEL[v.to]}` };
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: v.to };
  if (v.to === "changes_requested" || v.to === "rejected") patch.tgf_comment = v.comment;
  if (v.to === "confirmed" || v.to === "payment_pending") {
    patch.approved_at = now;
    patch.approved_by = userId;
    patch.tgf_comment = null;
  }
  if (v.to === "payment_pending") {
    // Payment link for the club. Until Shopify invoicing is connected it opens the portal's test checkout.
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    patch.invoice_url = `${siteUrl}/pay/${v.orderId}`;
    patch.invoice_sent_at = now;
    // Values must match the team_orders check constraints.
    patch.payment_status = "unpaid";
    patch.payment_method = "invoice";
    const { data: t } = await supabase.from("team_orders").select("total").eq("id", v.orderId).maybeSingle();
    patch.transaction_fee = Math.round(Number(t?.total ?? 0) * transactionFeePercent()) / 100;
  }
  if (from === "payment_pending" && v.to === "confirmed") {
    // TGF marks it paid by hand (paid outside the portal).
    const { data: t } = await supabase.from("team_orders").select("total, transaction_fee").eq("id", v.orderId).maybeSingle();
    patch.payment_status = "paid";
    patch.paid_at = now;
    patch.amount_paid = Number(t?.total ?? 0) + Number(t?.transaction_fee ?? 0);
  }
  if (v.to === "shipped" && v.tracking) patch.tracking_number = v.tracking;

  const { data, error } = await supabase.from("team_orders").update(patch).eq("id", v.orderId).select("id");
  if (error || !data?.length) return { ok: false, error: "Could not update the order" };
  return { ok: true };
}

// ---- Production tracking (TGF) -----------------------------------------------------------

const TrackingSchema = z.object({
  orderId: z.string().uuid(),
  stage: z.enum(["", "processing", "sublimation", "sewing", "factory_shipped", "in_transit"]),
  eta: z.string().trim().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dates must be YYYY-MM-DD"),
});

/** TGF confirms the real production stage and/or the estimated delivery date. Empty = automatic. */
export async function setTracking(raw: unknown): Promise<Result> {
  const parsed = TrackingSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_orders")
    .update({ production_stage: v.stage || null, estimated_delivery_date: v.eta || null })
    .eq("id", v.orderId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not update the tracking" };
  return { ok: true };
}

// ---- Factory export ------------------------------------------------------------------

const dateText = (d: string | null) => (d ? d.slice(0, 10) : "");

/**
 * The factory spreadsheet agreed with TGF (Dec 2026): "Order Summary" with the order details and
 * the size run per product, and "Player List" with one row per player and item. The size run
 * uses SUMIFS over the Player List (with the values precomputed), so edits in Excel update it.
 */
export function buildFactoryExport(order: ReviewOrder): { filename: string; data: Uint8Array } {
  const VERSION: Record<string, string> = { player: "Player version", fan: "Fan version" };

  // Player List
  const plHeader = ["Player", "Name on back", "Jersey #", "Product", "Version", "Size", "Qty", "Comments (optional)"];
  const first = 3; // first data row (1-based)
  const last = Math.max(first, first + order.lines.length - 1);
  const playerList: Sheet = {
    name: "Player List",
    rows: [
      [{ v: `PLAYER LIST · TGF-${order.number} · ${order.club} ${order.team}`, style: "title" }],
      plHeader.map((h) => ({ v: h, style: "header" as const })),
      ...order.lines.map((l) => [
        l.playerName,
        l.nameOnBack ?? "",
        l.number ?? "",
        l.product,
        l.version ? VERSION[l.version] : "—",
        l.size ?? "No size",
        l.quantity,
        l.notes ?? "",
      ]),
    ],
    widths: [24, 16, 10, 26, 16, 12, 7, 32],
    merges: ["A1:H1"],
    freezeRows: 2,
    autoFilter: `A2:H${last}`,
    rowHeights: { 1: 30 },
  };

  // Order Summary
  const run = sizeRun(order);
  const fee = order.personalizationFee;
  const info: [string, string][] = [
    ["TGF order #", `TGF-${order.number}`],
    ["Club", order.club],
    ["Team", order.team],
    ["Season", order.season ?? ""],
    ["Coach", [order.coachName, order.coachEmail].filter(Boolean).join(" · ")],
    ["Submitted", dateText(order.submittedAt)],
    ["Approved by TGF", dateText(order.approvedAt)],
    [
      "Personalization",
      `Name and number on Player version jerseys · numbers not on shorts · ${fee > 0 ? `$${fee.toFixed(2)} per name` : "no extra charge"}`,
    ],
    ["Notes for factory", order.notes ?? ""],
  ];
  const width = 3 + run.sizes.length; // Product, Version, sizes..., Total
  const rows: Cell[][] = [[{ v: "ORDER DETAILS", style: "title" }]];
  const merges = [`A1:${colName(Math.max(width - 1, 5))}1`];
  for (const [k, v] of info) {
    rows.push([{ v: k, style: "label" }, v]);
    merges.push(`B${rows.length}:F${rows.length}`);
  }
  rows.push([]);
  rows.push([{ v: "SIZE RUN (calculated from the Player List tab)", style: "bold" }]);
  const headerRow = rows.length + 1;
  rows.push([
    { v: "Product", style: "header" },
    { v: "Version", style: "header" },
    ...run.sizes.map((s) => ({ v: s, style: "header" as const })),
    { v: "Total", style: "header" },
  ]);
  const r = (col: string) => `'Player List'!$${col}$${first}:$${col}$${last}`;
  const firstRunRow = rows.length + 1;
  for (const p of run.products) {
    const row = rows.length + 1;
    const total = [...p.counts.values()].reduce((a, b) => a + b, 0);
    rows.push([
      { v: p.product, style: "bold" },
      p.version ? VERSION[p.version] : "—",
      ...run.sizes.map((s, i) => ({
        v: p.counts.get(s) ?? 0,
        f: `SUMIFS(${r("G")},${r("D")},$A${row},${r("E")},$B${row},${r("F")},${colName(2 + i)}$${headerRow})`,
      })),
      { v: total, style: "bold" as const, f: `SUM(C${row}:${colName(1 + run.sizes.length)}${row})` },
    ]);
  }
  const lastRunRow = rows.length;
  rows.push([
    { v: "Total pieces", style: "label" },
    { v: "", style: "label" },
    ...Array.from({ length: run.sizes.length + 1 }, (_, i) => {
      const col = colName(2 + i);
      const v = i < run.sizes.length
        ? run.products.reduce((n, p) => n + (p.counts.get(run.sizes[i]) ?? 0), 0)
        : order.lines.reduce((n, l) => n + l.quantity, 0);
      return { v, style: "total" as const, f: `SUM(${col}${firstRunRow}:${col}${lastRunRow})` };
    }),
  ]);
  rows.push([]);
  rows.push([{ v: "Players on this order", style: "bold" }, new Set(order.lines.map((l) => l.playerName)).size]);
  rows.push([{ v: "Order total", style: "bold" }, { v: order.total, style: "moneyBold" }]);
  rows.push([]);
  rows.push([{ v: `Generated by the TGF Club Portal · status: ${STATUS_LABEL[order.status]}`, style: "muted" }]);

  const summary: Sheet = {
    name: "Order Summary",
    rows,
    widths: [22, 16, ...run.sizes.map(() => 10), 10],
    merges,
    rowHeights: { 1: 36 },
  };

  const safe = `${order.club}-${order.team}`.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { filename: `TGF-${order.number}-${safe}.xlsx`, data: buildXlsx([summary, playerList]) };
}
