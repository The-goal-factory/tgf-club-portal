import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Handles links from Supabase emails (invitation, password recovery).
 *  Configure the email templates to point here:
 *  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      const needsPassword = type === "invite" || type === "recovery";
      return NextResponse.redirect(`${origin}${needsPassword ? "/auth/set-password" : "/"}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
