"use server";

import { redirect } from "next/navigation";
import { requireWorkspace } from "@/modules/auth/workspace";
import {
  addItemToOrder,
  createDraftOrder,
  createQuickOrder,
  createReorder,
  saveQuickOrder,
  deleteDraft,
  removeItemFromOrder,
  saveOrderGrid,
  submitOrder,
  type GridInput,
  type Result,
} from "@/modules/orders/form";

/** Coaches work on their own team; club admins on any team of their club (see workspace.ts).
 *  On an existing order the team is the order's own team. The database checks it again (RLS). */

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

async function coach(orderId?: string) {
  const { session, teamId, clubId } = await requireWorkspace(orderId);
  if (!teamId || !clubId) redirect("/coach");
  return { session, teamId, clubId };
}

function back(orderId: string, result: Result<unknown>, okKey: string): never {
  const base = `/coach/orders/${orderId}`;
  if (!result.ok) redirect(`${base}?error=${encodeURIComponent(result.error)}`);
  redirect(`${base}?ok=${okKey}`);
}

/** Reads the order grid: one hidden "player" field per row, cells named cell:<playerId>:<itemId>. */
function readGrid(f: FormData): GridInput {
  const players = f.getAll("player").map(String);
  const cells = new Map<string, Record<string, string>>();
  const qty = new Map<string, Record<string, string>>();
  for (const [key, value] of f.entries()) {
    const isCell = key.startsWith("cell:");
    if (!isCell && !key.startsWith("qty:")) continue;
    const [, playerId, itemId] = key.split(":");
    if (!playerId || !itemId) continue;
    const target = isCell ? cells : qty;
    const row = target.get(playerId) ?? {};
    row[itemId] = String(value);
    target.set(playerId, row);
  }
  return {
    title: str(f, "title"),
    requestedDeliveryDate: str(f, "requestedDeliveryDate"),
    notes: str(f, "notes"),
    players: players.map((id) => ({
      playerId: id,
      nameOnBack: str(f, `name:${id}`),
      number: str(f, `num:${id}`),
      note: str(f, `note:${id}`),
      cells: cells.get(id) ?? {},
      qty: qty.get(id) ?? {},
    })),
  };
}

export async function createOrderAction(formData: FormData) {
  const { session, teamId, clubId } = await coach();
  const result = await createDraftOrder(session, { id: teamId, clubId }, {
    title: str(formData, "title"),
    requestedDeliveryDate: str(formData, "requestedDeliveryDate"),
    notes: str(formData, "notes"),
    itemIds: formData.getAll("itemIds").map(String),
  });
  if (!result.ok) redirect(`/coach/orders/new?error=${encodeURIComponent(result.error)}`);
  redirect(`/coach/orders/${result.data!.id}?ok=order_created`);
}

export async function saveOrderAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  back(orderId, await saveOrderGrid(orderId, teamId, readGrid(formData)), "order_saved");
}

export async function submitOrderAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  const saved = await saveOrderGrid(orderId, teamId, readGrid(formData));
  if (!saved.ok) back(orderId, saved, "");
  const sent = await submitOrder(orderId, teamId);
  back(orderId, sent, sent.ok && sent.data === "club_review" ? "order_to_club" : "order_submitted");
}

export async function addItemAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  const saved = await saveOrderGrid(orderId, teamId, readGrid(formData));
  if (!saved.ok) back(orderId, saved, "");
  back(orderId, await addItemToOrder(orderId, teamId, str(formData, "addItemId")), "item_added");
}

export async function removeItemAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  const saved = await saveOrderGrid(orderId, teamId, readGrid(formData));
  if (!saved.ok) back(orderId, saved, "");
  back(orderId, await removeItemFromOrder(orderId, teamId, str(formData, "removeItemId")), "item_removed");
}

export async function deleteDraftAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  const result = await deleteDraft(orderId, teamId);
  if (!result.ok) back(orderId, result, "");
  redirect("/coach/orders?ok=order_deleted");
}

// ---- Quick orders (quantities per size, no roster) --------------------------------------

function readQuick(f: FormData) {
  const quantities: Record<string, string> = {};
  for (const [key, value] of f.entries()) {
    if (key.startsWith("q:")) quantities[key.slice(2)] = String(value);
  }
  return {
    title: str(f, "title"),
    requestedDeliveryDate: str(f, "requestedDeliveryDate"),
    notes: str(f, "notes"),
    quantities,
  };
}

export async function createQuickOrderAction(formData: FormData) {
  const { session, teamId, clubId } = await coach();
  const result = await createQuickOrder(session, { id: teamId, clubId }, {
    title: str(formData, "title"),
    requestedDeliveryDate: str(formData, "requestedDeliveryDate"),
    notes: str(formData, "notes"),
  });
  if (!result.ok) redirect(`/coach/orders/new?type=quick&error=${encodeURIComponent(result.error)}`);
  redirect(`/coach/orders/${result.data!.id}?ok=quick_created`);
}

export async function saveQuickAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  back(orderId, await saveQuickOrder(orderId, teamId, readQuick(formData)), "order_saved");
}

export async function submitQuickAction(formData: FormData) {
  const orderId = str(formData, "orderId");
  const { teamId } = await coach(orderId);
  const saved = await saveQuickOrder(orderId, teamId, readQuick(formData));
  if (!saved.ok) back(orderId, saved, "");
  const sent = await submitOrder(orderId, teamId);
  back(orderId, sent, sent.ok && sent.data === "club_review" ? "order_to_club" : "order_submitted");
}

export async function reorderAction(formData: FormData) {
  const sourceId = str(formData, "orderId");
  const { session, teamId, clubId } = await coach(sourceId);
  const result = await createReorder(session, { id: teamId, clubId }, sourceId);
  if (!result.ok) redirect(`/coach/orders/${encodeURIComponent(sourceId)}?error=${encodeURIComponent(result.error)}`);
  const { id, skipped } = result.data!;
  redirect(`/coach/orders/${id}?ok=reordered${skipped ? `&count=${skipped}` : ""}`);
}
