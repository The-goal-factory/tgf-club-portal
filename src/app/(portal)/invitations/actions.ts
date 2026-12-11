"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { sendInvitation } from "@/modules/auth/invitations";

/** Screens allowed to receive the result of an invitation (prevents open redirects). */
const RETURN_PATHS = ["/admin/clubs", "/club/coaches"] as const;

/**
 * Invites a club admin or a coach. The role is checked here on the server and again inside
 * sendInvitation (which decides who may invite whom); the middleware alone is never trusted.
 */
export async function inviteMember(formData: FormData) {
  const session = await requireRole("tgf_admin", "club_admin");

  const returnTo = String(formData.get("returnTo") ?? "");
  const clubPage = /^\/admin\/clubs\/[0-9a-f-]{36}$/.test(returnTo);
  const back = clubPage || (RETURN_PATHS as readonly string[]).includes(returnTo) ? returnTo : "/";

  const teamId = String(formData.get("teamId") ?? "");
  const result = await sendInvitation(session, {
    email: formData.get("email"),
    fullName: formData.get("fullName"),
    role: formData.get("role"),
    clubId: formData.get("clubId"),
    teamId: teamId === "" ? null : teamId,
  });

  if (!result.ok) redirect(`${back}?invite=error&msg=${encodeURIComponent(result.error)}`);
  redirect(`${back}?invite=${result.status}`);
}
