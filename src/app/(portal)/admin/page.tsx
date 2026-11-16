import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listClubs } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";
import { getShopName } from "@/modules/shopify/client";

async function shopifyStatus(): Promise<{ ok: boolean; text: string }> {
  if (!process.env.SHOPIFY_CLIENT_ID) return { ok: false, text: "Not configured yet (add the Shopify app credentials)." };
  try {
    return { ok: true, text: `Connected to ${await getShopName()}` };
  } catch (e) {
    return { ok: false, text: `Connection failed: ${(e as Error).message.slice(0, 160)}` };
  }
}

export default async function AdminOverview() {
  await requireRole("tgf_admin");
  const [orders, clubs, shopify] = await Promise.all([listOrders(), listClubs(), shopifyStatus()]);
  const count = (s: string[]) => orders.filter((o) => s.includes(o.status)).length;

  return (
    <>
      <div>
        <p className="eyebrow">The Goal Factory · admin</p>
        <h1>Overview</h1>
      </div>
      <div className="grid">
        <div className="card stat"><div className="n">{count(["submitted"])}</div><span className="muted">To review</span></div>
        <div className="card stat"><div className="n">{count(["payment_pending", "changes_requested"])}</div><span className="muted">Waiting on clubs</span></div>
        <div className="card stat"><div className="n">{count(["confirmed", "in_production", "quality_control"])}</div><span className="muted">In production</span></div>
        <div className="card stat"><div className="n">{clubs.length}</div><span className="muted">Clubs</span></div>
      </div>
      <p className={shopify.ok ? "pill t-good" : "pill t-warn"} style={{ alignSelf: "flex-start" }}>Shopify: {shopify.text}</p>
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Review queue</p>
        <OrdersTable orders={orders.filter((o) => o.status === "submitted")} showClub />
      </section>
    </>
  );
}
