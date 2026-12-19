"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BrandLogo } from "@/components/BrandLogo";

/**
 * Landing page for links in Supabase's DEFAULT email templates (invite, recovery).
 *
 * Without custom SMTP, Supabase does not let us edit the templates, so the email links point to
 * Supabase's /verify endpoint, which then redirects here with the session in the URL fragment
 * (#access_token=…&refresh_token=…&type=invite) or, in the PKCE flow, with ?code=…
 * The fragment never reaches the server, so this page reads it in the browser, stores the
 * session in cookies and sends the user on. /auth/confirm still handles ?token_hash= links for
 * when custom templates are enabled (see supabase/templates/invite.html).
 */
export default function AuthCallback() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);

    async function run() {
      if (hash.get("error") || query.get("error")) throw new Error("link");

      const code = query.get("code");
      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      const type = hash.get("type") ?? query.get("type");

      if (code) {
        // The browser client already exchanges ?code= on its own when it starts (detectSessionInUrl).
        // getSession() waits for that; only exchange by hand if it did not happen.
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }
      } else if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) throw error;
      } else {
        throw new Error("link");
      }

      // Remove the tokens from the address bar before moving on.
      window.history.replaceState(null, "", window.location.pathname);
      // PKCE links carry no type, so invite and reset links also pass ?next=set-password.
      const setPassword = type === "invite" || type === "recovery" || query.get("next") === "set-password";
      router.replace(setPassword ? "/auth/set-password" : "/");
    }

    run().catch(() => {
      setFailed(true);
      router.replace("/login?error=link");
    });
  }, [router]);

  return (
    <main className="login" style={{ gridTemplateColumns: "1fr" }}>
      <section className="form">
        <BrandLogo width={200} />
        <p className="eyebrow">TGF Club Portal</p>
        <h2>{failed ? "This link is no longer valid" : "Signing you in…"}</h2>
      </section>
    </main>
  );
}
