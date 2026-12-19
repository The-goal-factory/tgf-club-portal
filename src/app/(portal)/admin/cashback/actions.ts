"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { setCashbackPercent } from "@/modules/analytics/spend";

export async function setCashbackAction(formData: FormData) {
  await requireRole("tgf_admin");
  const result = await setCashbackPercent(String(formData.get("clubId") ?? ""), String(formData.get("percent") ?? ""));
  if (!result.ok) redirect(`/admin/cashback?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/cashback?ok=cashback_saved");
}
