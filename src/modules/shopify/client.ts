import "server-only";

/**
 * Shopify Admin GraphQL client for the "TGF Club Portal" app created in the Shopify Dev Dashboard
 * and installed on the TGF store (apps can no longer be created from the Shopify admin).
 *
 * Auth: client credentials grant. Tokens last 24 h (expires_in ≈ 86399 s). The token is cached
 * per server instance and renewed automatically 10 minutes before it expires, or right away if
 * Shopify answers 401. Concurrent requests share one token request.
 *   https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard
 *
 * Rate limits: HTTP 429 and GraphQL THROTTLED errors are retried with exponential backoff + jitter.
 */

const REFRESH_MARGIN_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

type CachedToken = { value: string; expiresAt: number };
let cached: CachedToken | null = null;
let inflight: Promise<string> | null = null;

export class ShopifyError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "ShopifyError";
  }
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new ShopifyError(`${name} is not set`);
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoff(attempt: number, retryAfterSeconds?: number | null): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return Math.min(retryAfterSeconds * 1000, MAX_DELAY_MS);
  const exp = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  return exp / 2 + Math.random() * (exp / 2); // "equal jitter"
}

async function requestToken(): Promise<string> {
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
  if (!res.ok) throw new ShopifyError(`Shopify token request failed: ${res.status}`, await res.text());

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cached = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 86_399) * 1000 };
  return cached.value;
}

/** Returns a valid token, renewing it before it expires. Exported for tests and health checks. */
export async function getAccessToken(): Promise<string> {
  if (cached && cached.expiresAt - REFRESH_MARGIN_MS > Date.now()) return cached.value;
  if (!inflight) inflight = requestToken().finally(() => (inflight = null));
  return inflight;
}

function invalidateToken() {
  cached = null;
}

type GraphQLError = { message: string; extensions?: { code?: string } };

export async function shopifyGraphQL<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const version = process.env.SHOPIFY_API_VERSION ?? "2026-10";
  const url = `https://${env("SHOPIFY_STORE_DOMAIN")}/admin/api/${version}/graphql.json`;
  let refreshedAfter401 = false;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await getAccessToken() },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });

    if (res.status === 401 && !refreshedAfter401) {
      invalidateToken(); // token revoked or expired early: get a new one once
      refreshedAfter401 = true;
      attempt--;
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      await sleep(backoff(attempt, Number(res.headers.get("Retry-After"))));
      continue;
    }
    if (!res.ok) throw new ShopifyError(`Shopify GraphQL HTTP ${res.status}`, await res.text());

    const json = (await res.json()) as { data?: T; errors?: GraphQLError[] };
    if (json.errors?.some((e) => e.extensions?.code === "THROTTLED")) {
      await sleep(backoff(attempt));
      continue;
    }
    if (json.errors?.length) throw new ShopifyError("Shopify GraphQL errors", json.errors);
    return json.data as T;
  }
  throw new ShopifyError(`Shopify request still throttled after ${MAX_ATTEMPTS} attempts`);
}

/** Quick connectivity check used by the admin panel. */
export async function getShopName(): Promise<string> {
  const data = await shopifyGraphQL<{ shop: { name: string } }>("{ shop { name } }");
  return data.shop.name;
}

export const variantGid = (id: number | string) => `gid://shopify/ProductVariant/${id}`;
