import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyShopifyWebhook } from "@/modules/shopify/webhooks";

/** Receives Shopify webhooks (orders/create, orders/paid, fulfillments/create, ...).
 *  Phase 8 adds the handlers; for now every verified event is stored once for later processing. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifyShopifyWebhook(raw, request.headers.get("x-shopify-hmac-sha256"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  const id = request.headers.get("x-shopify-webhook-id") ?? crypto.randomUUID();
  const topic = request.headers.get("x-shopify-topic") ?? "unknown";

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("webhook_events")
    .upsert({ id, topic, payload: JSON.parse(raw) }, { onConflict: "id", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: "store failed" }, { status: 500 });

  // Shopify retries anything that is not 2xx within a few seconds, so answer quickly.
  return NextResponse.json({ ok: true });
}
