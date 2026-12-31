import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { getShopifyStatus } from "@/modules/shopify/connect";
import { webhookSyncStatus } from "@/modules/shopify/webhooks";
import { connectShopifyAction, retryWebhooksAction } from "./actions";

const Mark = ({ ok }: { ok: boolean }) => (
  <span className={`chip ${ok ? "chip--ok" : "chip--warn"}`}>
    <Icon name={ok ? "check" : "alert"} />
    {ok ? "OK" : "Missing"}
  </span>
);

export default async function ShopifyPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; count?: string }>;
}) {
  await requireRole("tgf_admin");
  const { ok, error, count } = await searchParams;
  const s = await getShopifyStatus();
  const { pending, lastProcessedAt: lastSync } = await webhookSyncStatus();
  const scopesOk = s.scopes?.every((x) => x.granted) ?? false;
  const hooksOk = s.webhooks?.every((x) => x.ok) ?? false;
  const ready = s.connected && scopesOk && hooksOk;

  return (
    <>
      <div>
        <p className="eyebrow">Integration</p>
        <h1>Shopify connection</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          The portal uses the &ldquo;TGF Club Portal&rdquo; app installed on the store to send payment invoices and to
          count store sales by club. Run &ldquo;Connect Shopify&rdquo; after installing the app and again whenever the
          portal&apos;s address changes.
        </p>
      </div>

      <Notice ok={ok} error={error} count={count} />

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <b>{s.shop ? `${s.shop.name} · ${s.shop.domain}` : "Store not connected"}</b>
            <br />
            <small className="muted">
              {s.shop ? `Plan ${s.shop.plan} · ` : ""}Payments: {s.mode === "shopify" ? "Shopify invoices (live)" : "test checkout (demo)"}
            </small>
          </div>
          {ready ? (
            <span className="chip chip--ok"><Icon name="check" />Ready</span>
          ) : (
            <span className="chip chip--warn"><Icon name="alert" />Not ready</span>
          )}
        </div>
        {s.error && <p className="alert" role="alert" style={{ margin: 0 }}>{s.error}</p>}
        {s.connected && s.mode !== "shopify" && ready && (
          <p className="muted" style={{ margin: 0 }}>
            Everything is connected. Set PAYMENTS_MODE=shopify in Vercel and redeploy to send real invoices.
          </p>
        )}
      </section>

      <section className="card">
        <p className="eyebrow">1 · Settings in Vercel</p>
        <div className="tblwrap"><table><tbody>
          {s.env.map((e) => (
            <tr key={e.name}><td><code>{e.name}</code></td><td className="r"><Mark ok={e.set} /></td></tr>
          ))}
        </tbody></table></div>
      </section>

      {s.scopes && (
        <section className="card">
          <p className="eyebrow">2 · App permissions</p>
          <div className="tblwrap"><table><tbody>
            {s.scopes.map((x) => (
              <tr key={x.handle}><td><code>{x.handle}</code></td><td className="r"><Mark ok={x.granted} /></td></tr>
            ))}
          </tbody></table></div>
          {!scopesOk && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Add the missing permissions in the app&apos;s version in the Shopify Dev Dashboard, release it and
              approve the update in the store.
            </p>
          )}
        </section>
      )}

      <section className="card" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Sync</p>
          <b>{pending ? `${pending} Shopify ${pending === 1 ? "event" : "events"} waiting to be processed` : "Everything from Shopify is processed"}</b>
          <br />
          <small className="muted">
            Last event processed: {lastSync ? new Date(lastSync).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "none yet"}.
            Failed events are retried every night; you can also retry them now.
          </small>
        </div>
        {!!pending && (
          <form action={retryWebhooksAction}>
            <button className="btn" type="submit">Retry now</button>
          </form>
        )}
      </section>

      {s.webhooks && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p className="eyebrow" style={{ margin: 0 }}>3 · Webhooks to {s.webhookUrl}</p>
          <div className="tblwrap"><table><tbody>
            {s.webhooks.map((w) => (
              <tr key={w.topic}>
                <td><code>{w.topic.toLowerCase().replace("_", "/")}</code></td>
                <td className="muted" style={{ fontSize: 13 }}>{w.uri && !w.ok ? `now: ${w.uri}` : ""}</td>
                <td className="r"><Mark ok={w.ok} /></td>
              </tr>
            ))}
          </tbody></table></div>
          <form action={connectShopifyAction}>
            <button className="btn primary" type="submit" disabled={!scopesOk}>Connect Shopify</button>
          </form>
        </section>
      )}
    </>
  );
}
