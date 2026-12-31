"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { registerWebhooks } from "@/modules/shopify/connect";
import { processPendingWebhooks } from "@/modules/shopify/webhooks";

/** Registers (or moves) the portal's Shopify webhooks to this portal's address. */
export async function connectShopifyAction() {
  await requireRole("tgf_admin");
  let result: Awaited<ReturnType<typeof registerWebhooks>>;
  try {
    result = await registerWebhooks();
  } catch (e) {
    redirect(`/admin/shopify?error=${encodeURIComponent(`Shopify: ${e instanceof Error ? e.message : "could not connect"}`)}`);
  }
  if (result.errors.length) redirect(`/admin/shopify?error=${encodeURIComponent(result.errors.join(" · "))}`);
  redirect(`/admin/shopify?ok=shopify_connected&count=${result.created + result.moved}`);
}

/** Reprocesses Shopify events that failed or were cut off (same as the nightly retry). */
export async function retryWebhooksAction() {
  await requireRole("tgf_admin");
  let n = 0;
  try {
    for (let i = 0; i < 4; i++) {
      const done = await processPendingWebhooks(50);
      n += done;
      if (done < 50) break;
    }
  } catch (e) {
    redirect(`/admin/shopify?error=${encodeURIComponent(`Retry failed: ${e instanceof Error ? e.message : "unknown error"}`)}`);
  }
  redirect(`/admin/shopify?ok=webhooks_retried&count=${n}`);
}
