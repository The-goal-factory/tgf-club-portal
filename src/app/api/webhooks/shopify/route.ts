import { after, NextResponse, type NextRequest } from "next/server";
import { processStoredWebhook, storeWebhook, verifyShopifyWebhook } from "@/modules/shopify/webhooks";

export const runtime = "nodejs";      // node:crypto for the HMAC check
export const dynamic = "force-dynamic";

/**
 * Shopify webhooks: products/create|update|delete, orders/create|updated|paid, fulfillments/create.
 * 1. Read the RAW body and verify the HMAC before parsing anything.
 * 2. Insert the event first (unique on delivery id and on event id + topic). Duplicates stop here.
 * 3. Answer 200 right away (Shopify times out after 5 s) and process after the response with after().
 *    Anything that fails is retried by /api/cron/webhooks.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifyShopifyWebhook(raw, request.headers.get("x-shopify-hmac-sha256"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const webhookId = request.headers.get("x-shopify-webhook-id");
  const topic = request.headers.get("x-shopify-topic");
  if (!webhookId || !topic) return NextResponse.json({ error: "missing headers" }, { status: 400 });

  const isNew = await storeWebhook({
    webhookId,
    eventId: request.headers.get("x-shopify-event-id"),
    topic,
    shopDomain: request.headers.get("x-shopify-shop-domain"),
    triggeredAt: request.headers.get("x-shopify-triggered-at"),
    payload,
  });
  if (!isNew) return NextResponse.json({ ok: true, duplicate: true });

  after(() => processStoredWebhook(webhookId));
  return NextResponse.json({ ok: true });
}
