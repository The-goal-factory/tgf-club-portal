"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { inviteTgfAdmin, removeTgfAdmin } from "@/modules/auth/invitations";

/** TGF admins only: add or remove other portal admins (The Goal Factory staff). */

export async function inviteTgfAdminAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const result = await inviteTgfAdmin(session, {
    email: String(formData.get("email") ?? ""),
    fullName: String(formData.get("fullName") ?? ""),
  });
  if (!result.ok) redirect(`/admin/team?error=${encodeURIComponent(result.error)}`);
  redirect(`/admin/team?ok=admin_${result.status === "sent" ? "sent" : "added"}`);
}

export async function removeTgfAdminAction(formData: FormData) {
  const session = await requireRole("tgf_admin");
  const result = await removeTgfAdmin(session, String(formData.get("userId") ?? ""));
  if (!result.ok) redirect(`/admin/team?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/team?ok=admin_removed");
}
