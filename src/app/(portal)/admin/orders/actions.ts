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
 * changes, reject, and the production steps. "Approve & send payment link" creates the Shopify
 * invoice (draft order) when PAYMENTS_MODE=shopify; otherwise it uses the portal's test checkout.
 */
export async function moveOrderAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const orderId = String(formData.get("orderId") ?? "");
  const to = String(formData.get("to") ?? "");
  if (to === "payment_pending" && process.env.PAYMENTS_MODE === "shopify") {
    const base = `/admin/orders/${encodeURIComponent(orderId)}`;
    let r: DraftOrderResult;
    try {
      r = await approveWithInvoice(orderId);
    } catch (e) {
      redirect(`${base}?error=${encodeURIComponent(`Shopify: ${e instanceof Error ? e.message : "could not create the invoice"}`)}`);
    }
    if (!r.ok) {
      const msg = "failures" in r
        ? `Shopify no longer has: ${r.failures.map((f) => `${f.product}${f.size ? ` ${f.size}` : ""}`).join(", ")}. Nothing was sent.`
        : r.error;
      redirect(`${base}?error=${encodeURIComponent(msg)}`);
    }
    redirect(`${base}?ok=${r.invoiceSent ? "status_payment_pending_shopify" : "status_payment_pending_noemail"}`);
  }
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
  const { data: order } = await supabase.from("team_orders").select("status, shopify_draft_order_id").eq("id", orderId).single();
  if (!order || !canTgfMove(order.status as OrderStatus, "payment_pending")) {
    return { ok: false, error: "Only submitted orders can be approved" };
  }
  if (order.shopify_draft_order_id) {
    return { ok: false, error: "This order already has a Shopify invoice. Open it in Shopify to resend it." };
  }

  const result = await createDraftOrderForTeamOrder(supabase, orderId, { sendInvoice: true });
  if (!result.ok) return result; // nothing was created in Shopify; TGF sees the failing lines

  const { error } = await supabase
    .from("team_orders")
    .update({
      status: "payment_pending",
      payment_method: "invoice",
      payment_status: "unpaid",
      transaction_fee: result.fee,
      tgf_comment: null,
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
