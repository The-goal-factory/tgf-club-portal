"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth/session";
import { completeDemoPayment } from "@/modules/payments/demo";

export async function payDemoAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const orderId = String(formData.get("orderId") ?? "");
  const result = await completeDemoPayment(orderId);
  const base = `/pay/${encodeURIComponent(orderId)}`;
  if (!result.ok) redirect(`${base}?error=${encodeURIComponent(result.error)}`);
  redirect(`${base}?ok=payment_done`);
}
