import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SIZE_ORDER } from "@/modules/catalog/admin";
import type { OrderStatus } from "./status";
import { EDITABLE_BY_CLUB } from "./status";

/**
 * Team order form (Phase 6).
 *
 * A team order is a grid: one row per player, one column per product. Each cell is a size (one
 * line in team_order_lines). Name on back and number are per player and are copied onto every
 * personalized line. Prices, the personalization fee and the order total are set by the
 * database (triggers in 20261217000001_order_form.sql), never by this code or the browser.
 * Row level security limits everything to the coach's own team and to editable orders.
 */

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export const NAME_ON_BACK_MAX = 12;
/** Most units of one product a single player can get in a by-player order. */
export const PLAYER_MAX_QTY = 20;
const NAME_ON_BACK_RE = /^[A-Z0-9 .'\-]*$/;

export type FormItem = {
  id: string;
  title: string;
  productType: string | null;
  uniformType: string | null;
  version: "player" | "fan" | null;
  personalizable: boolean;
  price: number;
  imageUrl: string | null;
  sizes: { variantId: string; size: string }[];
};

export type FormPlayer = {
  id: string;
  firstName: string;
  lastName: string;
  number: number | null;
  jerseySize: string | null;
  shortsSize: string | null;
  socksSize: string | null;
  active: boolean;
};

export type FormLine = {
  id: string;
  playerId: string | null;
  playerName: string;
  itemId: string;
  variantId: string | null;
  number: number | null;
  nameOnBack: string | null;
  quantity: number;
  unitPrice: number;
  fee: number;
  notes: string | null;
};

export type OrderForm = {
  order: {
    id: string;
    number: number;
    title: string;
    status: OrderStatus;
    total: number;
    requestedDeliveryDate: string | null;
    notes: string | null;
    tgfComment: string | null;
    clubComment: string | null;
    submittedAt: string | null;
    orderType: "roster" | "quick";
    approvedAt: string | null;
    productionStage: string | null;
    productionStageAt: string | null;
    estimatedDeliveryDate: string | null;
    trackingNumber: string | null;
    teamId: string;
    clubId: string;
  };
  editable: boolean;
  personalizationFee: number;
  items: FormItem[]; // every product the team can order
  players: FormPlayer[]; // active roster + anyone already on the order
  lines: FormLine[];
  history: { fromStatus: OrderStatus | null; toStatus: OrderStatus; comment: string | null; at: string }[];
};

const sizeRank = (s: string | null) => {
  const i = s ? SIZE_ORDER.indexOf(s) : -1;
  return i < 0 ? 99 : i;
};

/** Which saved roster size fits a product: shorts, socks, or the jersey size for everything else. */
export function savedSizeFor(item: Pick<FormItem, "productType" | "title">, p: FormPlayer): string | null {
  const t = `${item.productType ?? ""} ${item.title}`.toLowerCase();
  if (t.includes("short")) return p.shortsSize;
  if (t.includes("sock")) return p.socksSize;
  if (t.includes("backpack") || t.includes("bag") || t.includes("accessor")) return null;
  return p.jerseySize;
}

/**
 * Products in the team's catalog: club-wide items plus items only for this team. `includeIds`
 * adds items TGF has since deactivated, so an existing order still shows everything it holds.
 */
export async function listTeamItems(clubId: string, teamId: string, includeIds: string[] = []): Promise<FormItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_catalog_items")
    .select(
      "id, team_id, club_price, uniform_type, version, personalizable, active, " +
        "product:products(title, product_type, image_url), approved:club_catalog_variants(variant:product_variants(id, size, deleted_at))",
    )
    .eq("club_id", clubId)
    .or(`team_id.is.null,team_id.eq.${teamId}`);
  if (error) throw error;

  type Row = {
    id: string;
    active: boolean;
    club_price: number;
    uniform_type: string | null;
    version: "player" | "fan" | null;
    personalizable: boolean;
    product: { title: string; product_type: string | null; image_url: string | null } | null;
    approved: { variant: { id: string; size: string | null; deleted_at: string | null } | null }[];
  };
  const typeRank = (u: string | null) => ["home", "away", "training"].indexOf(u ?? "") + 1 || 9;

  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.active || includeIds.includes(r.id))
    .map((r) => ({
      id: r.id,
      title: r.product?.title ?? "Product",
      productType: r.product?.product_type ?? null,
      uniformType: r.uniform_type,
      version: r.version,
      personalizable: r.personalizable && r.version !== "fan",
      price: Number(r.club_price),
      imageUrl: r.product?.image_url ?? null,
      sizes: r.approved
        .map((a) => a.variant)
        .filter((v): v is { id: string; size: string; deleted_at: null } => !!v && !!v.size && !v.deleted_at)
        .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
        .map((v) => ({ variantId: v.id, size: v.size })),
    }))
    .filter((i) => i.sizes.length > 0 || includeIds.includes(i.id))
    .sort((a, b) => typeRank(a.uniformType) - typeRank(b.uniformType) || a.title.localeCompare(b.title));
}

async function listTeamPlayers(teamId: string): Promise<FormPlayer[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("players")
    .select("id, first_name, last_name, jersey_number, jersey_size, shorts_size, socks_size, active")
    .eq("team_id", teamId)
    .order("jersey_number", { nullsFirst: false })
    .order("last_name");
  return (data ?? []).map((p) => ({
    id: p.id,
    firstName: p.first_name,
    lastName: p.last_name,
    number: p.jersey_number,
    jerseySize: p.jersey_size,
    shortsSize: p.shorts_size,
    socksSize: p.socks_size,
    active: p.active,
  }));
}

/** Loads an order with its grid. teamId limits it to a coach's team; null = any order the user can see (TGF). */
export async function getOrderForm(orderId: string, teamId: string | null): Promise<OrderForm | null> {
  if (!z.string().uuid().safeParse(orderId).success) return null;
  const supabase = await createClient();
  let q = supabase
    .from("team_orders")
    .select(
      "id, order_number, title, status, total, requested_delivery_date, notes, tgf_comment, club_comment, submitted_at, team_id, club_id, order_type, approved_at, production_stage, production_stage_at, estimated_delivery_date, tracking_number",
    )
    .eq("id", orderId);
  if (teamId) q = q.eq("team_id", teamId);
  const { data: o } = await q.maybeSingle();
  if (!o) return null;

  const [activeItems, allPlayers, linesRes, clubRes, histRes] = await Promise.all([
    listTeamItems(o.club_id, o.team_id),
    listTeamPlayers(o.team_id),
    supabase
      .from("team_order_lines")
      .select("id, player_id, player_name, catalog_item_id, variant_id, jersey_number, name_on_back, quantity, unit_price, personalization_fee, notes")
      .eq("team_order_id", o.id),
    supabase.from("clubs").select("personalization_fee").eq("id", o.club_id).maybeSingle(),
    supabase
      .from("order_status_history")
      .select("from_status, to_status, comment, created_at")
      .eq("team_order_id", o.id)
      .order("created_at"),
  ]);

  // Lines can point to products TGF deactivated after the order was made: keep showing them.
  const onOrderIds = [...new Set((linesRes.data ?? []).map((l) => l.catalog_item_id as string))];
  const missing = onOrderIds.filter((id) => !activeItems.some((i) => i.id === id));
  const items = missing.length
    ? [...activeItems, ...(await listTeamItems(o.club_id, o.team_id, missing)).filter((i) => missing.includes(i.id))]
    : activeItems;

  const lines: FormLine[] = (linesRes.data ?? []).map((l) => ({
    id: l.id,
    playerId: l.player_id,
    playerName: l.player_name,
    itemId: l.catalog_item_id,
    variantId: l.variant_id,
    number: l.jersey_number,
    nameOnBack: l.name_on_back,
    quantity: l.quantity,
    unitPrice: Number(l.unit_price),
    fee: Number(l.personalization_fee),
    notes: l.notes,
  }));

  // Items already on the order stay visible even if TGF hid them since.
  const onOrder = new Set(lines.map((l) => l.playerId));
  const players = allPlayers.filter((p) => p.active || onOrder.has(p.id));

  return {
    order: {
      id: o.id,
      number: o.order_number,
      title: o.title,
      status: o.status as OrderStatus,
      total: Number(o.total),
      requestedDeliveryDate: o.requested_delivery_date,
      notes: o.notes,
      tgfComment: o.tgf_comment,
      clubComment: o.club_comment ?? null,
      submittedAt: o.submitted_at,
      orderType: o.order_type as "roster" | "quick",
      approvedAt: o.approved_at,
      productionStage: o.production_stage,
      productionStageAt: o.production_stage_at,
      estimatedDeliveryDate: o.estimated_delivery_date,
      trackingNumber: o.tracking_number,
      teamId: o.team_id,
      clubId: o.club_id,
    },
    // Club admins can also fix an order waiting for their approval (club_review).
    editable:
      EDITABLE_BY_CLUB.includes(o.status as OrderStatus) ||
      (o.status === "club_review" && (await isClubAdminOf(supabase, o.club_id))),
    personalizationFee: Number(clubRes.data?.personalization_fee ?? 0),
    items,
    players,
    lines,
    history: (histRes.data ?? []).map((h) => ({
      fromStatus: (h.from_status as OrderStatus | null) ?? null,
      toStatus: h.to_status as OrderStatus,
      comment: h.comment,
      at: h.created_at,
    })),
  };
}

// ---- Create ----------------------------------------------------------------------------

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dates must be YYYY-MM-DD");

export const NewOrderSchema = z.object({
  title: z.string().trim().min(3, "Give the order a name").max(80),
  requestedDeliveryDate: optionalDate,
  notes: z
    .string()
    .trim()
    .max(1000)
    .transform((v) => (v === "" ? null : v)),
  itemIds: z.array(z.string().uuid()).min(1, "Choose at least one product"),
});

/**
 * Creates a draft order and one line per active player and chosen product, prefilled with the
 * player's saved size (left empty when the roster has no size for it).
 */
export async function createDraftOrder(
  session: { userId: string; fullName: string; email: string },
  team: { id: string; clubId: string },
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = NewOrderSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const v = parsed.data;
  const supabase = await createClient();

  const items = (await listTeamItems(team.clubId, team.id)).filter((i) => v.itemIds.includes(i.id));
  if (items.length !== v.itemIds.length) return { ok: false, error: "Some of those products are not available" };

  const { data: teamRow } = await supabase.from("teams").select("season_id").eq("id", team.id).maybeSingle();
  const { data: order, error } = await supabase
    .from("team_orders")
    .insert({
      title: v.title,
      club_id: team.clubId,
      team_id: team.id,
      season_id: teamRow?.season_id ?? null,
      created_by: session.userId,
      contact_name: session.fullName || null,
      contact_email: session.email || null,
      requested_delivery_date: v.requestedDeliveryDate,
      notes: v.notes,
    })
    .select("id")
    .single();
  if (error || !order) return { ok: false, error: "Could not create the order" };

  const players = (await listTeamPlayers(team.id)).filter((p) => p.active);
  const rows = players.flatMap((p) =>
    items.map((i) => {
      const saved = savedSizeFor(i, p);
      const size = i.sizes.find((s) => s.size === saved) ?? (i.sizes.length === 1 ? i.sizes[0] : undefined);
      return {
        team_order_id: order.id,
        player_id: p.id,
        player_name: `${p.firstName} ${p.lastName}`,
        catalog_item_id: i.id,
        variant_id: size?.variantId ?? null,
        jersey_number: i.personalizable ? p.number : null,
        name_on_back: i.personalizable ? defaultNameOnBack(p.lastName) : null,
        quantity: 1,
        unit_price: 0, // replaced by the database with the club price
      };
    }),
  );
  if (rows.length) {
    const { error: lErr } = await supabase.from("team_order_lines").insert(rows);
    if (lErr) {
      await supabase.from("team_orders").delete().eq("id", order.id);
      return { ok: false, error: "Could not start the order" };
    }
  }
  return { ok: true, data: { id: order.id } };
}

/** Last name in capitals, cut to the limit, without characters the printer can't do. */
export function defaultNameOnBack(lastName: string): string {
  return lastName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 .'\-]/g, "")
    .slice(0, NAME_ON_BACK_MAX)
    .trim();
}

// ---- Save the grid ---------------------------------------------------------------------

export type GridInput = {
  title: string;
  requestedDeliveryDate: string;
  notes: string;
  players: {
    playerId: string;
    nameOnBack: string;
    number: string;
    note: string;
    cells: Record<string, string>; // itemId -> variantId | "?" (needs a size) | "" (not ordered)
    qty?: Record<string, string>; // itemId -> how many of that product this player gets (default 1)
  }[];
};

/**
 * Replaces the order lines with what the grid shows. New lines are inserted before the old ones
 * are deleted, so a failure never leaves the coach with an empty draft.
 */
export async function saveOrderGrid(orderId: string, teamId: string, input: GridInput): Promise<Result> {
  const form = await getOrderForm(orderId, teamId);
  if (!form) return { ok: false, error: "Order not found" };
  if (!form.editable) return { ok: false, error: "This order can no longer be edited" };
  if (form.order.orderType === "quick") return { ok: false, error: "Use the quick order form for this order" };

  const header = z
    .object({ title: NewOrderSchema.shape.title, requestedDeliveryDate: optionalDate, notes: NewOrderSchema.shape.notes })
    .safeParse({ title: input.title, requestedDeliveryDate: input.requestedDeliveryDate, notes: input.notes });
  if (!header.success) return { ok: false, error: header.error.issues[0]?.message ?? "Please check the form" };

  const items = new Map(form.items.map((i) => [i.id, i]));
  const players = new Map(form.players.map((p) => [p.id, p]));
  const rows: Record<string, unknown>[] = [];

  for (const row of input.players) {
    const p = players.get(row.playerId);
    if (!p) continue;
    const numberText = row.number.trim();
    const number = numberText === "" ? null : Number(numberText);
    if (number !== null && (!Number.isInteger(number) || number < 0 || number > 999)) {
      return { ok: false, error: `${p.firstName} ${p.lastName}: the number must be 0–999` };
    }
    const nameOnBack = row.nameOnBack.trim().toUpperCase();
    if (nameOnBack.length > NAME_ON_BACK_MAX) {
      return { ok: false, error: `${p.firstName} ${p.lastName}: name on back is longer than ${NAME_ON_BACK_MAX} characters` };
    }
    if (!NAME_ON_BACK_RE.test(nameOnBack)) {
      return { ok: false, error: `${p.firstName} ${p.lastName}: use only letters, numbers, spaces, dots, dashes and apostrophes on the back` };
    }

    for (const [itemId, cell] of Object.entries(row.cells)) {
      if (cell === "") continue;
      const item = items.get(itemId);
      if (!item) continue;
      const variantId = cell === "?" ? null : cell;
      if (variantId && !item.sizes.some((s) => s.variantId === variantId)) {
        return { ok: false, error: `That size is not available for ${item.title}` };
      }
      const qtyText = (row.qty?.[itemId] ?? "").trim();
      const quantity = qtyText === "" ? 1 : Number(qtyText);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > PLAYER_MAX_QTY) {
        return { ok: false, error: `${p.firstName} ${p.lastName}: ${item.title} quantity must be 1–${PLAYER_MAX_QTY}` };
      }
      rows.push({
        team_order_id: orderId,
        player_id: p.id,
        player_name: `${p.firstName} ${p.lastName}`,
        catalog_item_id: itemId,
        variant_id: variantId,
        jersey_number: item.personalizable ? number : null,
        name_on_back: item.personalizable ? nameOnBack || null : null,
        quantity,
        unit_price: 0, // the database sets the club price
        notes: row.note.trim().slice(0, 300) || null,
      });
    }
  }

  const supabase = await createClient();
  const { error: hErr } = await supabase
    .from("team_orders")
    .update({
      title: header.data.title,
      requested_delivery_date: header.data.requestedDeliveryDate,
      notes: header.data.notes,
    })
    .eq("id", orderId);
  if (hErr) return { ok: false, error: "Could not save the order" };

  const oldIds = form.lines.map((l) => l.id);
  if (rows.length) {
    const { error } = await supabase.from("team_order_lines").insert(rows);
    if (error) return { ok: false, error: "Could not save the order lines" };
  }
  if (oldIds.length) {
    const { error } = await supabase.from("team_order_lines").delete().in("id", oldIds);
    if (error) return { ok: false, error: "Could not save the order lines" };
  }
  return { ok: true };
}

/** Adds a product column: one line per active player, prefilled with saved sizes. */
export async function addItemToOrder(orderId: string, teamId: string, itemId: string): Promise<Result> {
  const form = await getOrderForm(orderId, teamId);
  if (!form) return { ok: false, error: "Order not found" };
  if (!form.editable) return { ok: false, error: "This order can no longer be edited" };
  const item = form.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "That product is not available" };
  if (form.lines.some((l) => l.itemId === itemId)) return { ok: true };

  const byPlayer = new Map<string, FormLine>();
  for (const l of form.lines) if (l.playerId && !byPlayer.has(l.playerId)) byPlayer.set(l.playerId, l);

  const rows = form.players
    .filter((p) => p.active)
    .map((p) => {
      const saved = savedSizeFor(item, p);
      const size = item.sizes.find((s) => s.size === saved) ?? (item.sizes.length === 1 ? item.sizes[0] : undefined);
      const prev = form.lines.find((l) => l.playerId === p.id && l.nameOnBack);
      return {
        team_order_id: orderId,
        player_id: p.id,
        player_name: `${p.firstName} ${p.lastName}`,
        catalog_item_id: item.id,
        variant_id: size?.variantId ?? null,
        jersey_number: item.personalizable ? (prev?.number ?? p.number) : null,
        name_on_back: item.personalizable ? (prev?.nameOnBack ?? defaultNameOnBack(p.lastName)) : null,
        quantity: 1,
        unit_price: 0,
        notes: byPlayer.get(p.id)?.notes ?? null,
      };
    });
  if (!rows.length) return { ok: false, error: "Add players to the roster first" };
  const supabase = await createClient();
  const { error } = await supabase.from("team_order_lines").insert(rows);
  if (error) return { ok: false, error: "Could not add the product" };
  return { ok: true };
}

export async function removeItemFromOrder(orderId: string, teamId: string, itemId: string): Promise<Result> {
  const form = await getOrderForm(orderId, teamId);
  if (!form) return { ok: false, error: "Order not found" };
  if (!form.editable) return { ok: false, error: "This order can no longer be edited" };
  const supabase = await createClient();
  const { error } = await supabase.from("team_order_lines").delete().eq("team_order_id", orderId).eq("catalog_item_id", itemId);
  if (error) return { ok: false, error: "Could not remove the product" };
  return { ok: true };
}

// ---- Submit ----------------------------------------------------------------------------

/** Problems that block sending the order to TGF. Empty = ready. */
export function orderProblems(form: OrderForm): string[] {
  const problems: string[] = [];
  if (!form.lines.length) problems.push("The order has no products yet.");
  if (form.order.orderType === "quick") {
    if (form.lines.some((l) => !l.variantId)) problems.push("Every line needs a size.");
    return problems;
  }

  const items = new Map(form.items.map((i) => [i.id, i]));
  const missingSize = new Set<string>();
  const missingNumber = new Set<string>();
  const numbers = new Map<number, Set<string>>();

  for (const l of form.lines) {
    if (!l.variantId) missingSize.add(l.playerName);
    const item = items.get(l.itemId);
    if (item?.personalizable) {
      if (l.number == null) missingNumber.add(l.playerName);
      else {
        const who = numbers.get(l.number) ?? new Set<string>();
        who.add(l.playerId ?? l.playerName);
        numbers.set(l.number, who);
      }
    }
  }
  const list = (s: Set<string>) => [...s].slice(0, 4).join(", ") + (s.size > 4 ? ` and ${s.size - 4} more` : "");
  if (missingSize.size) problems.push(`Choose a size for ${list(missingSize)}.`);
  if (missingNumber.size) problems.push(`Add a jersey number for ${list(missingNumber)}.`);
  for (const [n, who] of numbers) if (who.size > 1) problems.push(`#${n} is used by more than one player.`);
  return problems;
}

async function isClubAdminOf(supabase: Awaited<ReturnType<typeof createClient>>, clubId: string): Promise<boolean> {
  const { data } = await supabase.rpc("is_club_admin", { c: clubId });
  return data === true;
}

/** Sends the order on. A coach's order goes to the club admin first (club_review) when the club has
 *  one; a club admin's order — or one they approve — goes to The Goal Factory (submitted).
 *  The database enforces the same rule (guard_team_order_update). */
export async function submitOrder(orderId: string, teamId: string): Promise<Result<"club_review" | "submitted">> {
  const form = await getOrderForm(orderId, teamId);
  if (!form) return { ok: false, error: "Order not found" };
  if (!form.editable) return { ok: false, error: "This order was already sent" };
  const problems = orderProblems(form);
  if (problems.length) return { ok: false, error: problems.join(" ") };

  const supabase = await createClient();
  const [needsClub, isAdmin] = await Promise.all([
    supabase.rpc("club_requires_approval", { c: form.order.clubId }).then((r) => r.data === true),
    isClubAdminOf(supabase, form.order.clubId),
  ]);
  const status = needsClub && !isAdmin ? "club_review" : "submitted";
  const { data, error } = await supabase
    .from("team_orders")
    .update({ status })
    .eq("id", orderId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not send the order" };
  return { ok: true, data: status };
}

export async function deleteDraft(orderId: string, teamId: string): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_orders")
    .delete()
    .eq("id", orderId)
    .eq("team_id", teamId)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Only drafts can be deleted" };
  return { ok: true };
}

// ---- Quick orders ------------------------------------------------------------------------
// For partners that order a number of uniforms by size (e.g. 5 sets, 30 uniforms) without a
// roster: no player names or numbers, just quantities. Same review, export and tracking.

export const QUICK_LINE_NAME = "Team order";
export const QUICK_MAX_QTY = 500;

export async function createQuickOrder(
  session: { userId: string; fullName: string; email: string },
  team: { id: string; clubId: string },
  raw: { title: string; requestedDeliveryDate: string; notes: string },
): Promise<Result<{ id: string }>> {
  const parsed = NewOrderSchema.pick({ title: true, requestedDeliveryDate: true, notes: true }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: teamRow } = await supabase.from("teams").select("season_id").eq("id", team.id).maybeSingle();
  const { data: order, error } = await supabase
    .from("team_orders")
    .insert({
      title: v.title,
      club_id: team.clubId,
      team_id: team.id,
      season_id: teamRow?.season_id ?? null,
      created_by: session.userId,
      contact_name: session.fullName || null,
      contact_email: session.email || null,
      requested_delivery_date: v.requestedDeliveryDate,
      notes: v.notes,
      order_type: "quick",
    })
    .select("id")
    .single();
  if (error || !order) return { ok: false, error: "Could not create the order" };
  return { ok: true, data: { id: order.id } };
}

/** Replaces a quick order's lines: quantities keyed "itemId:variantId". */
export async function saveQuickOrder(
  orderId: string,
  teamId: string,
  input: { title: string; requestedDeliveryDate: string; notes: string; quantities: Record<string, string> },
): Promise<Result> {
  const form = await getOrderForm(orderId, teamId);
  if (!form) return { ok: false, error: "Order not found" };
  if (form.order.orderType !== "quick") return { ok: false, error: "This is not a quick order" };
  if (!form.editable) return { ok: false, error: "This order can no longer be edited" };

  const header = NewOrderSchema.pick({ title: true, requestedDeliveryDate: true, notes: true }).safeParse(input);
  if (!header.success) return { ok: false, error: header.error.issues[0]?.message ?? "Please check the form" };

  const items = new Map(form.items.map((i) => [i.id, i]));
  const rows: Record<string, unknown>[] = [];
  for (const [key, value] of Object.entries(input.quantities)) {
    const text = value.trim();
    if (text === "" || text === "0") continue;
    const qty = Number(text);
    const [itemId, variantId] = key.split(":");
    const item = items.get(itemId);
    if (!item) continue;
    const size = item.sizes.find((s) => s.variantId === variantId);
    if (!size) return { ok: false, error: `That size is not available for ${item.title}` };
    if (!Number.isInteger(qty) || qty < 0 || qty > QUICK_MAX_QTY) {
      return { ok: false, error: `${item.title} ${size.size}: enter a whole number from 0 to ${QUICK_MAX_QTY}` };
    }
    rows.push({
      team_order_id: orderId,
      player_id: null,
      player_name: QUICK_LINE_NAME,
      catalog_item_id: itemId,
      variant_id: variantId,
      quantity: qty,
      unit_price: 0, // the database sets the club price
    });
  }

  const supabase = await createClient();
  const { error: hErr } = await supabase
    .from("team_orders")
    .update({
      title: header.data.title,
      requested_delivery_date: header.data.requestedDeliveryDate,
      notes: header.data.notes,
    })
    .eq("id", orderId);
  if (hErr) return { ok: false, error: "Could not save the order" };

  const oldIds = form.lines.map((l) => l.id);
  if (rows.length) {
    const { error } = await supabase.from("team_order_lines").insert(rows);
    if (error) return { ok: false, error: "Could not save the quantities" };
  }
  if (oldIds.length) {
    const { error } = await supabase.from("team_order_lines").delete().in("id", oldIds);
    if (error) return { ok: false, error: "Could not save the quantities" };
  }
  return { ok: true };
}

// ---- Reorder -------------------------------------------------------------------------------

/**
 * Starts a new draft from an earlier order of the same team: same products, sizes, numbers and
 * names, at today's club prices (the database prices every line again). Players no longer on the
 * roster and products TGF has removed are left out; a size TGF no longer offers is left empty so
 * the coach picks it again. The coach reviews and sends it like any draft.
 */
export async function createReorder(
  session: { userId: string; fullName: string; email: string },
  team: { id: string; clubId: string },
  sourceOrderId: string,
): Promise<Result<{ id: string; skipped: number }>> {
  const source = await getOrderForm(sourceOrderId, team.id);
  if (!source) return { ok: false, error: "Order not found" };
  if (source.order.status === "draft") return { ok: false, error: "This order is still a draft. Edit it instead." };

  const supabase = await createClient();
  const [items, players, { data: teamRow }] = await Promise.all([
    listTeamItems(team.clubId, team.id),
    listTeamPlayers(team.id),
    supabase.from("teams").select("season_id").eq("id", team.id).maybeSingle(),
  ]);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const activePlayers = new Set(players.filter((p) => p.active).map((p) => p.id));

  const title = `Reorder · ${source.order.title}`.slice(0, 80);
  const { data: order, error } = await supabase
    .from("team_orders")
    .insert({
      title,
      club_id: team.clubId,
      team_id: team.id,
      season_id: teamRow?.season_id ?? null,
      created_by: session.userId,
      contact_name: session.fullName || null,
      contact_email: session.email || null,
      notes: `Copied from TGF-${source.order.number}`,
      order_type: source.order.orderType,
    })
    .select("id")
    .single();
  if (error || !order) return { ok: false, error: "Could not create the order" };

  let skipped = 0;
  const rows = source.lines.flatMap((l) => {
    const item = itemById.get(l.itemId);
    if (!item || (l.playerId && !activePlayers.has(l.playerId))) {
      skipped++;
      return [];
    }
    const stillOffered = l.variantId && item.sizes.some((s) => s.variantId === l.variantId);
    return [{
      team_order_id: order.id,
      player_id: l.playerId,
      player_name: l.playerName,
      catalog_item_id: l.itemId,
      variant_id: stillOffered ? l.variantId : null,
      jersey_number: item.personalizable ? l.number : null,
      name_on_back: item.personalizable ? l.nameOnBack : null,
      quantity: l.quantity,
      notes: l.notes,
      unit_price: 0, // replaced by the database with today's club price
    }];
  });
  if (rows.length) {
    const { error: lErr } = await supabase.from("team_order_lines").insert(rows);
    if (lErr) {
      await supabase.from("team_orders").delete().eq("id", order.id);
      return { ok: false, error: "Could not copy the order" };
    }
  }
  return { ok: true, data: { id: order.id, skipped } };
}

/** Who asked for the changes on an order in changes_requested: its club admin or The Goal Factory. */
export function changesRequestedBy(form: OrderForm): "club" | "tgf" | null {
  if (form.order.status !== "changes_requested") return null;
  const last = [...form.history].reverse().find((h) => h.toStatus === "changes_requested");
  return last?.fromStatus === "club_review" ? "club" : "tgf";
}

/** True when this club has a club admin, so coaches' orders need club approval first. */
export async function clubRequiresApproval(clubId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("club_requires_approval", { c: clubId });
  return data === true;
}
