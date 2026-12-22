"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth/session";
import { completeDemoPayment } from "@/modules/payments/demo";
import { clubRequiresApproval } from "@/modules/orders/form";

export async function payDemoAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "coach" && session.clubId && (await clubRequiresApproval(session.clubId))) {
    redirect("/coach?error=" + encodeURIComponent("Your club admin handles the payment."));
  }
  const orderId = String(formData.get("orderId") ?? "");
  const result = await completeDemoPayment(orderId);
  const base = `/pay/${encodeURIComponent(orderId)}`;
  if (!result.ok) redirect(`${base}?error=${encodeURIComponent(result.error)}`);
  redirect(`${base}?ok=payment_done`);
}
