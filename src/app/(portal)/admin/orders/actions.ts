"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/modules/auth/session";
import { canTgfMove, type OrderStatus } from "@/modules/orders/status";
import { moveOrder, setTracking } from "@/modules/orders/review";
import { createDraftOrderForTeamOrder, type DraftOrderResult } from "@/modules/shopify/draftOrders";

/**
 * TGF moves an order to its next status from the review page: approve (confirmed), ask for
 * changes, reject, and the production steps. Approving here does not invoice through Shopify;
 * until the Shopify app is installed TGF invoices as it does today.
 */
export async function moveOrderAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const orderId = String(formData.get("orderId") ?? "");
  const to = String(formData.get("to") ?? "");
  const result = await moveOrder(session.userId, {
    orderId,
    to,
    comment: String(formData.get("comment") ?? ""),
    tracking: String(formData.get("tracking") ?? ""),
  });
  const base = `/admin/orders/${encodeURIComponent(orderId)}`;
  if (!result.ok) redirect(`${base}?error=${encodeURIComponent(result.error)}`);
  redirect(`${base}?ok=status_${to}`);
}

const ApproveSchema = z.object({ orderId: z.string().uuid() });

/**
 * TGF approves a submitted order and invoices it through Shopify.
 * The role is checked here on the server; the middleware alone is never trusted.
 * Payment on terms (Net 30) waits for the client's decision on which clubs use it.
 */
export async function approveWithInvoice(orderId: string): Promise<DraftOrderResult> {
  const session = await requireRole("tgf_admin");
  const parsed = ApproveSchema.safeParse({ orderId });
  if (!parsed.success) return { ok: false, error: "Invalid order id" };

  const supabase = await createClient(); // runs as the TGF user: RLS still applies
  const { data: order } = await supabase.from("team_orders").select("status").eq("id", orderId).single();
  if (!order || !canTgfMove(order.status as OrderStatus, "payment_pending")) {
    return { ok: false, error: "Only submitted orders can be approved" };
  }

  const result = await createDraftOrderForTeamOrder(supabase, orderId, { sendInvoice: true });
  if (!result.ok) return result; // nothing was created in Shopify; TGF sees the failing lines

  const { error } = await supabase
    .from("team_orders")
    .update({
      status: "payment_pending",
      payment_method: "invoice",
      shopify_draft_order_id: result.draftOrderId,
      invoice_url: result.invoiceUrl,
      invoice_sent_at: result.invoiceSent ? new Date().toISOString() : null,
      approved_at: new Date().toISOString(),
      approved_by: session.userId,
    })
    .eq("id", orderId);
  if (error) return { ok: false, error: `Draft ${result.draftOrderId} created but the order was not updated: ${error.message}` };

  revalidatePath("/admin/orders"); // path revalidation only re-renders; no shared data cache is used
  return result;
}

/** TGF confirms the production stage or the estimated delivery date shown to the club. */
export async function setTrackingAction(formData: FormData) {
  await requireRole("tgf_admin");
  const orderId = String(formData.get("orderId") ?? "");
  const result = await setTracking({
    orderId,
    stage: String(formData.get("stage") ?? ""),
    eta: String(formData.get("eta") ?? ""),
  });
  const base = `/admin/orders/${encodeURIComponent(orderId)}`;
  if (!result.ok) redirect(`${base}?error=${encodeURIComponent(result.error)}`);
  redirect(`${base}?ok=tracking_saved`);
}
