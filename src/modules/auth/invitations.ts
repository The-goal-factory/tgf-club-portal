import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SessionContext } from "./session";

/**
 * Invitations: the only way into the portal (public sign-up is off).
 *
 * Who can invite whom (checked here, on the server, because this module uses the service role
 * and therefore bypasses row level security):
 *   - TGF admin  → club admin of any club, or coach of any team.
 *   - Club admin → coach of a team in a club they administer.
 *   - Coach      → nobody.
 *
 * Flow: validate → authorize → save the invitation → create the auth user and send the email
 * (Supabase Auth, SMTP = Resend) → create the membership so the role exists on first sign-in.
 * The email link (Supabase default template) lands on /auth/callback, which stores the session
 * and sends the user to /auth/set-password. /auth/confirm covers custom templates (token_hash).
 */

export const InviteSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
    fullName: z.string().trim().min(2).max(120),
    role: z.enum(["club_admin", "coach"]),
    clubId: z.string().uuid(),
    teamId: z.string().uuid().nullable(),
  })
  .refine((v) => v.role === "club_admin" || v.teamId !== null, {
    message: "A coach needs a team",
    path: ["teamId"],
  });

export type InviteInput = z.infer<typeof InviteSchema>;

export type InviteResult =
  | { ok: true; status: "sent" | "access_added" }
  | { ok: false; error: string };

export function canInvite(inviter: SessionContext, input: InviteInput): boolean {
  if (inviter.role === "tgf_admin") return true;
  if (inviter.role !== "club_admin" || input.role !== "coach") return false;
  return inviter.memberships.some((m) => m.role === "club_admin" && m.club_id === input.clubId);
}

export async function sendInvitation(inviter: SessionContext, raw: unknown): Promise<InviteResult> {
  const parsed = InviteSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid invitation" };
  const input = parsed.data;

  if (!canInvite(inviter, input)) return { ok: false, error: "You can't invite to this club or role" };

  const db = createAdminClient();

  // The team must belong to the club (the form could be tampered with).
  if (input.teamId) {
    const { data: team } = await db.from("teams").select("club_id").eq("id", input.teamId).maybeSingle();
    if (!team || team.club_id !== input.clubId) return { ok: false, error: "That team is not in this club" };
  }
  const teamId = input.role === "club_admin" ? null : input.teamId;

  const { data: invitation, error: invErr } = await db
    .from("invitations")
    .insert({
      email: input.email,
      full_name: input.fullName,
      club_id: input.clubId,
      team_id: teamId,
      role: input.role,
      invited_by: inviter.userId,
    })
    .select("id")
    .single();
  if (invErr || !invitation) return { ok: false, error: "Could not save the invitation" };

  // Someone who already has an account just gets the new access, without another email.
  const { data: existing } = await db.from("profiles").select("id, full_name").ilike("email", input.email).maybeSingle();
  let userId = existing?.id as string | undefined;
  let status: "sent" | "access_added" = "access_added";
  if (existing) {
    // The account already works, so the invitation is accepted right away. Keep the name given
    // here when the account was created without one (e.g. from the Supabase dashboard).
    await db.from("invitations").update({ accepted_at: new Date().toISOString() }).eq("id", invitation.id);
    if (!existing.full_name) await db.from("profiles").update({ full_name: input.fullName }).eq("id", existing.id);
  }

  if (!userId) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const { data, error } = await db.auth.admin.inviteUserByEmail(input.email, {
      data: { full_name: input.fullName },
      redirectTo: `${siteUrl}/auth/callback?next=set-password`,
    });
    if (error || !data.user) {
      await db.from("invitations").delete().eq("id", invitation.id);
      return { ok: false, error: "The invitation email could not be sent" };
    }
    userId = data.user.id;
    status = "sent";
  }

  const { error: memErr } = await db
    .from("memberships")
    .insert({ user_id: userId, club_id: input.clubId, team_id: teamId, role: input.role });
  if (memErr && memErr.code !== "23505") {
    return { ok: false, error: "The invitation was sent but the access could not be saved" };
  }

  return { ok: true, status };
}

export type InvitationRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: "club_admin" | "coach";
  team_id: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
};

// ---- TGF admins ------------------------------------------------------------------------
// Portal admins (The Goal Factory staff) are not tied to a club, so they don't use the
// invitations table. Only an existing TGF admin can add or remove one; the flag can only be
// changed with the service role (profiles.is_tgf_admin is not writable by users).

export const TgfAdminSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  fullName: z.string().trim().min(2, "Enter their name").max(120),
});

export type TgfAdmin = { id: string; email: string; fullName: string; lastSignIn: string | null; isYou: boolean };

export async function listTgfAdmins(viewer: SessionContext): Promise<TgfAdmin[]> {
  if (viewer.role !== "tgf_admin") return [];
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("id, email, full_name").eq("is_tgf_admin", true).order("email");
  const rows = data ?? [];
  const users = await Promise.all(rows.map((p) => db.auth.admin.getUserById(p.id)));
  return rows.map((p, i) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name ?? "",
    lastSignIn: users[i].data.user?.last_sign_in_at ?? null,
    isYou: p.id === viewer.userId,
  }));
}

export async function inviteTgfAdmin(inviter: SessionContext, raw: unknown): Promise<InviteResult> {
  if (inviter.role !== "tgf_admin") return { ok: false, error: "Only TGF admins can add TGF admins" };
  const parsed = TgfAdminSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid invitation" };
  const input = parsed.data;
  const db = createAdminClient();

  const { data: existing } = await db.from("profiles").select("id, is_tgf_admin").ilike("email", input.email).maybeSingle();
  let userId = existing?.id as string | undefined;
  let status: "sent" | "access_added" = "access_added";
  if (existing?.is_tgf_admin) return { ok: false, error: "That person is already a TGF admin" };

  if (!userId) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const { data, error } = await db.auth.admin.inviteUserByEmail(input.email, {
      data: { full_name: input.fullName },
      redirectTo: `${siteUrl}/auth/callback?next=set-password`,
    });
    if (error || !data.user) return { ok: false, error: "The invitation email could not be sent" };
    userId = data.user.id;
    status = "sent";
  }

  const { error } = await db.from("profiles").update({ is_tgf_admin: true }).eq("id", userId);
  if (error) return { ok: false, error: "The invitation was sent but admin access could not be saved" };
  return { ok: true, status };
}

export async function removeTgfAdmin(inviter: SessionContext, userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (inviter.role !== "tgf_admin") return { ok: false, error: "Only TGF admins can remove TGF admins" };
  if (!z.string().uuid().safeParse(userId).success) return { ok: false, error: "Invalid user" };
  if (userId === inviter.userId) return { ok: false, error: "You can't remove your own admin access" };
  const db = createAdminClient();
  const { data, error } = await db.from("profiles").update({ is_tgf_admin: false }).eq("id", userId).eq("is_tgf_admin", true).select("id");
  if (error || !data?.length) return { ok: false, error: "Could not remove that admin" };
  return { ok: true };
}
