// Static security rules for the repo. Runs in CI (see .github/workflows/ci.yml).
// 1. The service-role key / admin client may only be used by invitations, webhooks and the webhook cron.
// 2. No shared Next.js cache (unstable_cache, revalidateTag, "use cache") — data here depends on the user and RLS.
// 3. Every file with server actions ("use server") must check the role on the server (requireRole / getSession /
//    requireWorkspace, which calls requireRole),
//    except the explicit allowlist (login and password pages, which run before a role exists).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

const SERVICE_ROLE_ALLOWED = [
  "src/lib/supabase/admin.ts",
  "src/modules/shopify/webhooks.ts",
  "src/modules/auth/invitations.ts",
  // Test checkout: records a payment the way the Shopify "order paid" webhook will (PAYMENTS_MODE=shopify turns it off).
  "src/modules/payments/demo.ts",
  "src/app/api/webhooks/",
  "src/app/api/cron/",
];
const SERVER_ACTION_WITHOUT_ROLE_ALLOWED = ["src/app/login/actions.ts", "src/app/auth/set-password/page.tsx"];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|mjs|js)$/.test(name) ? [p] : [];
  });
}

const errors = [];
const allowed = (file, list) => list.some((a) => file === a || (a.endsWith("/") && file.startsWith(a)));

for (const abs of walk(SRC)) {
  const file = relative(ROOT, abs).split("\\").join("/");
  const code = readFileSync(abs, "utf8");

  if (/SUPABASE_SERVICE_ROLE_KEY|createAdminClient/.test(code) && !allowed(file, SERVICE_ROLE_ALLOWED)) {
    errors.push(`${file}: uses the service role. Allowed only in: ${SERVICE_ROLE_ALLOWED.join(", ")}`);
  }
  if (/\bunstable_cache\b|\brevalidateTag\b|["']use cache["']/.test(code)) {
    errors.push(`${file}: shared Next.js cache is not allowed for user/RLS-dependent data`);
  }
  if (/["']use server["']/.test(code) && !allowed(file, SERVER_ACTION_WITHOUT_ROLE_ALLOWED)) {
    if (!/\brequireRole\(|\bgetSession\(|\brequireWorkspace\(/.test(code)) {
      errors.push(`${file}: server action without a server-side role check (requireRole/getSession/requireWorkspace)`);
    }
  }
}

if (errors.length) {
  console.error("Security check failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log("Security check passed");
