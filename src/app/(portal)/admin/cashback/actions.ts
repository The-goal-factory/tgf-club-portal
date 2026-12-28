"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { setCashbackPercent } from "@/modules/analytics/spend";
import { importStoreSalesSince } from "@/modules/shopify/webhooks";

export async function setCashbackAction(formData: FormData) {
  await requireRole("tgf_admin");
  const result = await setCashbackPercent(String(formData.get("clubId") ?? ""), String(formData.get("percent") ?? ""));
  if (!result.ok) redirect(`/admin/cashback?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/cashback?ok=cashback_saved");
}

/** Imports past store sales from Shopify (once, after connecting the store), split by club tag. */
export async function importStoreSalesAction(formData: FormData) {
  await requireRole("tgf_admin");
  const since = String(formData.get("since") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) redirect(`/admin/cashback?error=${encodeURIComponent("Pick a start date")}`);
  let checked = 0;
  try {
    checked = (await importStoreSalesSince(since)).orders;
  } catch (e) {
    redirect(`/admin/cashback?error=${encodeURIComponent(`Shopify import failed: ${e instanceof Error ? e.message : "unknown error"}`)}`);
  }
  redirect(`/admin/cashback?ok=store_imported&count=${checked}`);
}
