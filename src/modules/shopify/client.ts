import "server-only";

/**
 * Shopify Admin GraphQL client for an app created in the Shopify Dev Dashboard and installed
 * on the TGF store. Uses the client credentials grant: tokens last 24 hours, so we cache one
 * per server instance and request a new one shortly before it expires.
 * Docs: https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard
 */

type CachedToken = { value: string; expiresAt: number };
let cached: CachedToken | null = null;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function getAccessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 5 * 60_000) return cached.value;

  const res = await fetch(`https://${env("SHOPIFY_STORE_DOMAIN")}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: env("SHOPIFY_CLIENT_ID"),
      client_secret: env("SHOPIFY_CLIENT_SECRET"),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Shopify token request failed: ${res.status} ${await res.text()}`);

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cached = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 86_399) * 1000,
  };
  return cached.value;
}

export async function shopifyGraphQL<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const version = process.env.SHOPIFY_API_VERSION ?? "2026-10";
  const res = await fetch(
    `https://${env("SHOPIFY_STORE_DOMAIN")}/admin/api/${version}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": await getAccessToken(),
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`Shopify GraphQL HTTP ${res.status}: ${await res.text()}`);

  const json = (await res.json()) as { data?: T; errors?: unknown };
  if (json.errors) throw new Error(`Shopify GraphQL errors: ${JSON.stringify(json.errors)}`);
  return json.data as T;
}

/** Quick connectivity check used by the admin panel. */
export async function getShopName(): Promise<string> {
  const data = await shopifyGraphQL<{ shop: { name: string } }>("{ shop { name } }");
  return data.shop.name;
}
