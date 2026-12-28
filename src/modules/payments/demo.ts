import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Payment step, simulated until the Shopify app is connected.
 *
 * Today: TGF approves an order "with payment link"; the order moves to payment_pending and its
 * invoice_url points to the portal's own test checkout (/pay/<order id>). Completing that test
 * payment marks the order paid and confirmed, as Shopify's "order paid" webhook will do later.
 * When Shopify invoicing is live, invoice_url becomes the Shopify draft-order invoice link and
 * PAYMENTS_MODE is set to "shopify", which turns the test checkout off.
 */
export const demoPaymentsEnabled = () => (process.env.PAYMENTS_MODE ?? "demo") !== "shopify";

export type PaymentView = {
  id: string;
  number: number;
  title: string;
  status: string;
  /** Products (the cashback base). */
  total: number;
  /** Transaction fee added to the invoice (0 if none). */
  fee: number;
  /** What the club pays: products + fee. */
  due: number;
  club: { name: string; short_name: string | null; color: string | null; logo_url: string | null } | null;
  team: string | null;
  invoiceUrl: string | null;
  invoiceSentAt: string | null;
  paymentStatus: string | null;
  paidAt: string | null;
  amountPaid: number | null;
};

/** The order as the signed-in user may see it (RLS decides), with its payment fields. */
export async function getPayment(orderId: string): Promise<PaymentView | null> {
  if (!z.string().uuid().safeParse(orderId).success) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_orders")
    .select("id, order_number, title, status, total, transaction_fee, invoice_url, invoice_sent_at, payment_status, paid_at, amount_paid, club:clubs(name, short_name, color, logo_url), team:teams(name)")
    .eq("id", orderId)
    .maybeSingle();
  if (!data) return null;
  const o = data as unknown as {
    id: string; order_number: number; title: string; status: string; total: number; transaction_fee: number | null;
    invoice_url: string | null; invoice_sent_at: string | null; payment_status: string | null;
    paid_at: string | null; amount_paid: number | null;
    club: PaymentView["club"]; team: { name: string } | null;
  };
  return {
    id: o.id,
    number: o.order_number,
    title: o.title,
    status: o.status,
    total: Number(o.total),
    fee: Number(o.transaction_fee ?? 0),
    due: Math.round((Number(o.total) + Number(o.transaction_fee ?? 0)) * 100) / 100,
    club: o.club,
    team: o.team?.name ?? null,
    invoiceUrl: o.invoice_url,
    invoiceSentAt: o.invoice_sent_at,
    paymentStatus: o.payment_status,
    paidAt: o.paid_at,
    amountPaid: o.amount_paid === null ? null : Number(o.amount_paid),
  };
}

/** Orders waiting for payment that the signed-in user can see (for dashboard reminders). */
export async function listAwaitingPayment(filter: { teamId?: string; clubId?: string } = {}) {
  const supabase = await createClient();
  let q = supabase
    .from("team_orders")
    .select("id, order_number, title, total, invoice_url")
    .eq("status", "payment_pending")
    .order("order_number");
  if (filter.teamId) q = q.eq("team_id", filter.teamId);
  if (filter.clubId) q = q.eq("club_id", filter.clubId);
  const { data } = await q;
  return (data ?? []) as { id: string; order_number: number; title: string; total: number; invoice_url: string | null }[];
}

/**
 * Completes the TEST payment for an order the user can see. The user's own client checks
 * visibility; the status change itself is written with the service role, as a Shopify webhook
 * would, because clubs can never move an order to confirmed themselves.
 */
export async function completeDemoPayment(orderId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!demoPaymentsEnabled()) return { ok: false, error: "Test payments are turned off. Use the Shopify payment link." };
  const order = await getPayment(orderId);
  if (!order) return { ok: false, error: "Order not found" };
  if (order.status !== "payment_pending") return { ok: false, error: "This order is not waiting for payment" };

  const now = new Date().toISOString();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("team_orders")
    .update({
      status: "confirmed",
      payment_status: "paid",
      paid_at: now,
      amount_paid: order.due,
      // Production (and its tracking) starts when the order is paid.
      approved_at: now,
    })
    .eq("id", orderId)
    .eq("status", "payment_pending")
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not record the payment" };
  return { ok: true };
}
