"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/modules/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Club admins decide on a coach's order waiting for club approval (status club_review):
 *  approve it (→ submitted, it reaches The Goal Factory) or send it back to the coach with a comment.
 *  The database enforces the same rules (guard_team_order_update). */

const Decision = z.object({
  orderId: z.string().uuid(),
  decision: z.enum(["approve", "send_back"]),
  comment: z.string().trim().max(500).optional(),
});

export async function clubDecisionAction(formData: FormData) {
  await requireRole("club_admin");
  const parsed = Decision.safeParse({
    orderId: formData.get("orderId"),
    decision: formData.get("decision"),
    comment: formData.get("comment") ?? undefined,
  });
  if (!parsed.success) redirect("/club/orders?error=" + encodeURIComponent("Invalid request"));
  const { orderId, decision, comment } = parsed.data;
  const base = `/club/orders/${orderId}`;

  if (decision === "send_back" && !comment) {
    redirect(`${base}?error=${encodeURIComponent("Tell the coach what to change before sending it back.")}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_orders")
    .update(
      decision === "approve"
        ? { status: "submitted" }
        : { status: "changes_requested", club_comment: comment },
    )
    .eq("id", orderId)
    .eq("status", "club_review")
    .select("id");
  if (error || !data?.length) {
    redirect(`${base}?error=${encodeURIComponent("This order is no longer waiting for your approval.")}`);
  }
  redirect(`${base}?ok=${decision === "approve" ? "club_approved" : "club_sent_back"}`);
}
