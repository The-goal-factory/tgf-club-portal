import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Service-role client. Bypasses row level security.
 *  Only for trusted server code: invitations, Shopify sync and webhooks.
 *  Never import this from a Client Component. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
