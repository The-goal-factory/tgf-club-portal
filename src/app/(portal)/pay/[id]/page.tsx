import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClubCrest } from "@/components/ClubCrest";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { clubRequiresApproval } from "@/modules/orders/form";
import { demoPaymentsEnabled, getPayment } from "@/modules/payments/demo";
import { payDemoAction } from "./actions";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Payment page the club reaches from "Pay now". A test checkout until Shopify invoicing is connected. */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireRole();
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  // In clubs with a club admin, the admin pays; coaches there never see amounts.
  if (session.role === "coach" && session.clubId && (await clubRequiresApproval(session.clubId))) {
    redirect(`/coach/orders/${encodeURIComponent(id)}?error=${encodeURIComponent("Your club admin handles the payment for this order.")}`);
  }
  const p = await getPayment(id);
  if (!p) notFound();

  const back =
    session.role === "tgf_admin" ? `/admin/orders/${p.id}` : session.role === "coach" ? `/coach/orders/${p.id}` : "/club";
  const demo = demoPaymentsEnabled();

  return (
    <>
      <div>
        <p className="eyebrow"><Link href={back}>TGF-{p.number}</Link> · Payment</p>
        <h1>{p.paidAt ? "Payment received" : "Pay your order"}</h1>
      </div>
      <Notice ok={ok} error={error} />

      {demo && (
        <p className="pill t-warn" style={{ alignSelf: "flex-start" }}>
          Test mode · no real payment is made. Online payment through the TGF store is connected soon.
        </p>
      )}

      <section className="card" style={{ display: "grid", gap: 16, maxWidth: 560 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <ClubCrest club={p.club} size={48} />
          <div>
            <b>{p.club?.name}</b>
            <div className="muted">{p.team} · {p.title}</div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          <span className="muted">Order total</span>
          <span className="stat"><span className="n">{money(p.due)}</span></span>
          {p.fee > 0 && (
            <small className="muted">Products {money(p.total)} + transaction fee {money(p.fee)} · no shipping or taxes</small>
          )}
        </div>

        {p.paidAt ? (
          <>
            <p style={{ margin: 0 }}>
              <b>Paid {money(p.amountPaid ?? p.due)}</b> on {day(p.paidAt)}. Production has started; follow it from your order.
            </p>
            <Link className="btn primary" href={back}>See order status</Link>
          </>
        ) : p.status !== "payment_pending" ? (
          <p className="muted" style={{ margin: 0 }}>This order is not waiting for a payment.</p>
        ) : demo ? (
          <form action={payDemoAction} style={{ display: "grid", gap: 10 }}>
            <input type="hidden" name="orderId" value={p.id} />
            <button className="btn primary" type="submit" style={{ padding: 14 }}>Complete test payment · {money(p.due)}</button>
            <small className="muted">
              This simulates the club paying. The order moves to Confirmed and production tracking starts.
            </small>
          </form>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Use the payment link The Goal Factory sent you.</p>
        )}
      </section>
    </>
  );
}
