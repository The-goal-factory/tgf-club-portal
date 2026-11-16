import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Shopify webhooks: verification, storage (idempotent) and processing.
 * Processing uses the service role (no user session exists) and only calls the
 * sync functions defined in supabase/migrations/*_audit_fixes.sql, which ignore stale payloads.
 */

/** Verifies X-Shopify-Hmac-Sha256 against the RAW body (call before JSON.parse). */
export function verifyShopifyWebhook(rawBody: string, hmacHeader: string | null): boolean {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!secret || !hmacHeader) return false;
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const a = Buffer.from(digest);
  const b = Buffer.from(hmacHeader);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type IncomingWebhook = {
  webhookId: string;          // X-Shopify-Webhook-Id: unique per delivery
  eventId: string | null;     // X-Shopify-Event-Id: shared by deliveries of one merchant action
  topic: string;
  shopDomain: string | null;
  triggeredAt: string | null;
  payload: unknown;
};

/** Inserts the event first. Returns false when it was already received (duplicate delivery). */
export async function storeWebhook(w: IncomingWebhook): Promise<boolean> {
  const supabase = createAdminClient();
  const { error } = await supabase.from("webhook_events").insert({
    id: w.webhookId,
    event_id: w.eventId,
    topic: w.topic,
    shop_domain: w.shopDomain,
    triggered_at: w.triggeredAt,
    payload: w.payload,
  });
  if (!error) return true;
  if (error.code === "23505") return false; // unique violation: already stored
  throw new Error(`Could not store webhook: ${error.message}`);
}

// ---- payload shapes (REST webhook JSON) -----------------------------------------
type RestVariant = { id: number; title?: string; option1?: string | null; option2?: string | null; sku?: string | null; price?: string };
type RestProduct = {
  id: number; title: string; product_type?: string; tags?: string; updated_at: string;
  image?: { src?: string } | null; options?: { name: string; position: number }[]; variants?: RestVariant[];
};
type RestOrder = {
  id: number; admin_graphql_api_id?: string; name: string; email?: string | null; created_at: string; updated_at: string;
  total_price: string; financial_status: string | null; fulfillment_status: string | null;
  tags?: string; note_attributes?: { name: string; value: string }[];
  total_outstanding?: string; line_items?: { product_id: number | null }[];
};
type RestFulfillment = { order_id: number; tracking_number?: string | null; tracking_numbers?: string[] };

const splitTags = (tags?: string) => (tags ?? "").split(",").map((t) => t.trim()).filter(Boolean);

function optionValue(p: RestProduct, v: RestVariant, names: string[]): string | null {
  const opt = p.options?.find((o) => names.includes(o.name.toLowerCase()));
  if (!opt) return null;
  return (opt.position === 1 ? v.option1 : opt.position === 2 ? v.option2 : null) ?? null;
}

const PAYMENT_STATUS: Record<string, string> = {
  pending: "unpaid", authorized: "authorized", partially_paid: "partially_paid", paid: "paid",
  partially_refunded: "partially_refunded", refunded: "refunded", voided: "voided",
};

// ---- processing -------------------------------------------------------------------
export async function processWebhook(topic: string, payload: unknown, triggeredAt: string | null): Promise<string> {
  const db = createAdminClient();

  if (topic === "products/create" || topic === "products/update") {
    const p = payload as RestProduct;
    const { data, error } = await db.rpc("sync_shopify_product", {
      p: {
        shopify_product_id: p.id,
        title: p.title,
        product_type: p.product_type ?? null,
        image_url: p.image?.src ?? null,
        tags: splitTags(p.tags),
        updated_at: p.updated_at,
        variants: (p.variants ?? []).map((v) => ({
          shopify_variant_id: v.id,
          title: v.title ?? null,
          size: optionValue(p, v, ["size", "talla"]) ?? v.option1 ?? null,
          color: optionValue(p, v, ["color", "colour"]),
          sku: v.sku ?? null,
          price: v.price ?? null,
        })),
      },
    });
    if (error) throw error;
    return String(data);
  }

  if (topic === "products/delete") {
    const { id } = payload as { id: number };
    const { data, error } = await db.rpc("soft_delete_shopify_product", {
      p_shopify_product_id: id,
      p_triggered_at: triggeredAt ?? new Date().toISOString(),
    });
    if (error) throw error;
    return String(data);
  }

  if (topic === "orders/create" || topic === "orders/updated" || topic === "orders/paid") {
    const o = payload as RestOrder;
    const orderGid = o.admin_graphql_api_id ?? `gid://shopify/Order/${o.id}`;
    const portalOrderId = o.note_attributes?.find((a) => a.name === "portal_order_id")?.value;

    if (portalOrderId) {
      const total = Number(o.total_price);
      const outstanding = o.total_outstanding != null ? Number(o.total_outstanding) : null;
      const { data, error } = await db.rpc("apply_shopify_order_to_team_order", {
        p: {
          team_order_id: portalOrderId,
          shopify_order_id: orderGid,
          payment_status: PAYMENT_STATUS[o.financial_status ?? "pending"] ?? "unpaid",
          amount_paid: outstanding != null ? Math.max(total - outstanding, 0) : null,
          updated_at: o.updated_at,
        },
      });
      if (error) throw error;
      return String(data);
    }

    const { data, error } = await db.rpc("upsert_individual_order", {
      p: {
        shopify_order_id: orderGid,
        order_name: o.name,
        customer_email: o.email ?? null,
        total: o.total_price,
        financial_status: o.financial_status,
        fulfillment_status: o.fulfillment_status,
        created_at: o.created_at,
        updated_at: o.updated_at,
        product_ids: (o.line_items ?? []).map((l) => l.product_id).filter((x): x is number => x != null),
      },
    });
    if (error) throw error;
    return String(data);
  }

  if (topic === "fulfillments/create") {
    const f = payload as RestFulfillment;
    const { data, error } = await db.rpc("apply_shopify_fulfillment", {
      p_shopify_order_id: `gid://shopify/Order/${f.order_id}`,
      p_tracking: f.tracking_number ?? f.tracking_numbers?.[0] ?? null,
    });
    if (error) throw error;
    return String(data);
  }

  return "ignored_topic";
}

/** Processes one stored event and records the outcome. Safe to call more than once. */
export async function processStoredWebhook(id: string): Promise<void> {
  const db = createAdminClient();
  const { data: ev } = await db
    .from("webhook_events")
    .select("id, topic, payload, triggered_at, processed_at, attempts")
    .eq("id", id)
    .maybeSingle();
  if (!ev || ev.processed_at) return;

  try {
    await processWebhook(ev.topic, ev.payload, ev.triggered_at);
    await db.from("webhook_events").update({ processed_at: new Date().toISOString(), attempts: ev.attempts + 1, last_error: null }).eq("id", id);
  } catch (e) {
    await db.from("webhook_events").update({ attempts: ev.attempts + 1, last_error: (e as Error).message.slice(0, 500) }).eq("id", id);
  }
}

/** Retries events that failed or were interrupted (called by the cron route). */
export async function processPendingWebhooks(limit = 50): Promise<number> {
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data } = await db
    .from("webhook_events")
    .select("id")
    .is("processed_at", null)
    .lt("attempts", 5)
    .lt("received_at", cutoff)
    .order("received_at")
    .limit(limit);
  for (const row of data ?? []) await processStoredWebhook(row.id);
  return data?.length ?? 0;
}
