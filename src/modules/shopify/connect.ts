import "server-only";
import { headers } from "next/headers";
import { shopifyGraphQL } from "./client";

/**
 * "Connect Shopify" (TGF admin): checks the app credentials and scopes, and registers the
 * webhooks the portal needs, pointing at this portal's address. Safe to run again at any time:
 * existing subscriptions are kept, moved to the new address (after a domain change) or created.
 * Callers must check the TGF role first.
 */

export const REQUIRED_SCOPES = ["read_products", "read_orders", "read_draft_orders", "write_draft_orders", "read_fulfillments"];

export const WEBHOOK_TOPICS = [
  "PRODUCTS_CREATE",
  "PRODUCTS_UPDATE",
  "PRODUCTS_DELETE",
  "ORDERS_CREATE",
  "ORDERS_UPDATED",
  "ORDERS_PAID",
  "ORDERS_CANCELLED",
  "REFUNDS_CREATE",
  "FULFILLMENTS_CREATE",
] as const;

const ENV_NAMES = ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET", "SHOPIFY_WEBHOOK_SECRET"] as const;

type Sub = { id: string; topic: string; uri: string };

export type ShopifyStatus = {
  env: { name: string; set: boolean }[];
  mode: string;
  webhookUrl: string;
  connected: boolean;
  shop?: { name: string; domain: string; plan: string };
  scopes?: { handle: string; granted: boolean }[];
  webhooks?: { topic: string; uri: string | null; ok: boolean }[];
  error?: string;
};

/** The portal's public address: NEXT_PUBLIC_SITE_URL, or the address this request came in on. */
export async function portalUrl(): Promise<string> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (fromEnv && fromEnv.startsWith("https://")) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `https://${host}`;
}

const STATUS_QUERY = /* GraphQL */ `
  query PortalConnection {
    shop { name myshopifyDomain plan { publicDisplayName } }
    currentAppInstallation { accessScopes { handle } }
    webhookSubscriptions(first: 100) { nodes { id topic uri } }
  }`;

export async function getShopifyStatus(): Promise<ShopifyStatus> {
  const webhookUrl = `${await portalUrl()}/api/webhooks/shopify`;
  const env = ENV_NAMES.map((name) => ({ name, set: Boolean(process.env[name]) }));
  const base = { env, mode: process.env.PAYMENTS_MODE ?? "demo", webhookUrl, connected: false };
  if (env.some((e) => !e.set)) return { ...base, error: "Add the missing Shopify settings in Vercel, then redeploy." };

  try {
    const data = await shopifyGraphQL<{
      shop: { name: string; myshopifyDomain: string; plan: { publicDisplayName: string } };
      currentAppInstallation: { accessScopes: { handle: string }[] };
      webhookSubscriptions: { nodes: Sub[] };
    }>(STATUS_QUERY);
    const granted = new Set(data.currentAppInstallation.accessScopes.map((s) => s.handle));
    // write_* includes read_* in Shopify.
    const has = (s: string) => granted.has(s) || (s.startsWith("read_") && granted.has(s.replace("read_", "write_")));
    const subs = data.webhookSubscriptions.nodes;
    return {
      ...base,
      connected: true,
      shop: { name: data.shop.name, domain: data.shop.myshopifyDomain, plan: data.shop.plan.publicDisplayName },
      scopes: REQUIRED_SCOPES.map((handle) => ({ handle, granted: has(handle) })),
      webhooks: WEBHOOK_TOPICS.map((topic) => {
        const s = subs.find((x) => x.topic === topic);
        return { topic, uri: s?.uri ?? null, ok: s?.uri === webhookUrl };
      }),
    };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : "Could not reach Shopify" };
  }
}

const CREATE = /* GraphQL */ `
  mutation PortalWebhookCreate($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }`;

const UPDATE = /* GraphQL */ `
  mutation PortalWebhookUpdate($id: ID!, $sub: WebhookSubscriptionInput!) {
    webhookSubscriptionUpdate(id: $id, webhookSubscription: $sub) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }`;

/** Creates or moves every webhook to this portal. Returns how many changed and any errors. */
export async function registerWebhooks(): Promise<{ created: number; moved: number; errors: string[] }> {
  const uri = `${await portalUrl()}/api/webhooks/shopify`;
  const data = await shopifyGraphQL<{ webhookSubscriptions: { nodes: Sub[] } }>(
    `{ webhookSubscriptions(first: 100) { nodes { id topic uri } } }`,
  );
  const subs = data.webhookSubscriptions.nodes;
  let created = 0;
  let moved = 0;
  const errors: string[] = [];
  for (const topic of WEBHOOK_TOPICS) {
    const existing = subs.find((s) => s.topic === topic);
    if (existing?.uri === uri) continue;
    type Payload = { webhookSubscription: { id: string } | null; userErrors: { message: string }[] };
    const res = existing
      ? (await shopifyGraphQL<{ webhookSubscriptionUpdate: Payload }>(UPDATE, { id: existing.id, sub: { uri } })).webhookSubscriptionUpdate
      : (await shopifyGraphQL<{ webhookSubscriptionCreate: Payload }>(CREATE, { topic, sub: { uri, format: "JSON" } })).webhookSubscriptionCreate;
    if (res.userErrors.length) errors.push(`${topic.toLowerCase().replace("_", "/")}: ${res.userErrors.map((e) => e.message).join("; ")}`);
    else if (existing) moved++;
    else created++;
  }
  return { created, moved, errors };
}
