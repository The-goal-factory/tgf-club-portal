"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/modules/auth/session";
import { canTgfMove, type OrderStatus } from "@/modules/orders/status";
import { createDraftOrderForTeamOrder, type DraftOrderResult } from "@/modules/shopify/draftOrders";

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
