"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { registerWebhooks } from "@/modules/shopify/connect";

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
