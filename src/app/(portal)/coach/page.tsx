import Link from "next/link";
import { Icon } from "@/components/Icon";
import { OrderList } from "@/components/OrderList";
import { requireWorkspace } from "@/modules/auth/workspace";
import { getClub, getTeam, listPlayers } from "@/modules/clubs/queries";
import { clubPhoto } from "@/modules/clubs/photos";
import { listOrders } from "@/modules/orders/queries";
import { catalogPreview, orderExtras } from "@/modules/orders/cards";
import { orderTracking, shortDate } from "@/modules/orders/tracking";
import { COUNTED_STATUSES } from "@/modules/analytics/spend";
import { clubRequiresApproval } from "@/modules/orders/form";
import { listAwaitingPayment } from "@/modules/payments/demo";

const money = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const moneyShort = (n: number) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const SIZE_ORDER = ["YXS", "YS", "YM", "YL", "YXL", "AXS", "AS", "AM", "AL", "AXL", "A2XL", "A3XL"];

/** Coach dashboard (redesign: Main / MobileDashboard). */
export default async function CoachDashboard() {
  const { teamId, isClubAdmin } = await requireWorkspace();
  if (!teamId) return <div className="card pad">Your account is not assigned to a team yet.</div>;

  const [team, players, orders, toPay] = await Promise.all([
    getTeam(teamId),
    listPlayers(teamId),
    listOrders({ teamId: teamId }),
    listAwaitingPayment({ teamId: teamId }),
  ]);
  const [extras, catalog, club] = await Promise.all([
    orderExtras(orders.slice(0, 5).map((o) => o.id)),
    team ? catalogPreview(team.club_id) : Promise.resolve({ count: 0, images: [] as string[] }),
    team ? getClub(team.club_id) : Promise.resolve(null),
  ]);
  const photo = clubPhoto(club?.slug);

  const needsFix = orders.find((o) => o.status === "changes_requested");
  const waitingClub = orders.filter((o) => o.status === "club_review");
  const showPrices = isClubAdmin; // coaches never see prices or totals
  // Who pays: the club admin; a coach only in a club that has no club admin yet.
  const canPay = isClubAdmin || !(team && (await clubRequiresApproval(team.club_id)));
  const purchased = orders.filter((o) => COUNTED_STATUSES.includes(o.status)).reduce((s, o) => s + Number(o.total ?? 0), 0);

  // The order to feature: the one in production arriving soonest (else the latest shipped).
  const live = orders
    .map((o) => ({ o, t: orderTracking(o) }))
    .filter((x) => x.t && x.o.status !== "delivered")
    .sort((a, b) => (a.t!.estimatedDelivery?.getTime() ?? 0) - (b.t!.estimatedDelivery?.getTime() ?? 0))[0];
  const liveStepIndex = live ? live.t!.steps.findIndex((s) => s.state === "current") : -1;
  const liveStep = live && liveStepIndex >= 0 ? live.t!.steps[liveStepIndex] : null;
  const stepNumber = liveStepIndex >= 0 ? liveStepIndex + 1 : live ? live.t!.steps.filter((s) => s.state === "done").length : 0;
  const totalSteps = live?.t!.steps.length ?? 7;

  // Previews built from the real roster: three players, and the most common jersey sizes.
  const preview = players.slice(0, 3);
  const sizeCount = new Map<string, number>();
  for (const p of players) if (p.jersey_size) sizeCount.set(p.jersey_size, (sizeCount.get(p.jersey_size) ?? 0) + 1);
  const topSizes = [...sizeCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .sort((a, b) => SIZE_ORDER.indexOf(a[0]) - SIZE_ORDER.indexOf(b[0]));
  const quickSizes = topSizes.length ? topSizes : [["YL", 4], ["AS", 6], ["AM", 8], ["AL", 2]] as [string, number][];

  return (
    <>
      <header className="row between" style={{ flexWrap: "wrap" }}>
        <div>
          <p className="eb">Welcome back, Coach</p>
          <h1 className="h" style={{ fontSize: 44, marginTop: 12 }}>{team?.name ?? "Your team"}</h1>
        </div>
        <Link href="/coach/orders/new" className="btn btn--primary btn--lg">
          <Icon name="plus" />
          New order
        </Link>
      </header>

      {live && (
        <section className="card card--dark hero-order">
          <div className="body">
            <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
              <span className="mono" style={{ color: "var(--side-muted)" }}>TGF-{live.o.order_number} · {live.o.title}</span>
              <span className="chip" style={{ background: "#fff", color: "var(--ink)" }}>
                <Icon name={live.o.status === "shipped" ? "truck" : "printer"} />
                {live.o.status === "shipped" ? "Shipped" : "In production"}
              </span>
            </div>
            <div>
              <div style={{ fontSize: 13, color: "var(--side-muted)" }}>Estimated delivery</div>
              <div className="h big" style={{ fontSize: 64, marginTop: 4 }}>{shortDate(live.t!.estimatedDelivery)}</div>
            </div>
            <div className="bar" role="img" aria-label={`Stage ${stepNumber} of ${totalSteps}`} style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}>
              {Array.from({ length: totalSteps }, (_, i) => <i key={i} className={i < stepNumber ? "f" : ""} />)}
            </div>
            <div className="row between" style={{ flexWrap: "wrap" }}>
              <span style={{ fontSize: 14 }}>
                Stage {stepNumber} of {totalSteps} · <strong>{liveStep?.label ?? "In production"}</strong>
                {liveStep?.detail ? ` — ${liveStep.detail.toLowerCase()}` : ""}
              </span>
              <Link href={`/coach/orders/${live.o.id}`} className="btn btn--inverse">
                Track order
                <Icon name="arrow" />
              </Link>
            </div>
          </div>
          <div className="photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt={`${club?.name ?? "Team"} in TGF kits`} style={{ objectPosition: photo.position }} />
          </div>
        </section>
      )}

      {waitingClub.length > 0 && (
        <div className="notice">
          <Icon name="shield" />
          <div className="grow" style={{ minWidth: 220 }}>
            <strong>
              {waitingClub.length === 1
                ? `TGF-${waitingClub[0].order_number} is waiting for club approval.`
                : `${waitingClub.length} orders are waiting for club approval.`}
            </strong>
            <div style={{ fontSize: 13 }}>
              {isClubAdmin ? "Review and approve them so they reach The Goal Factory." : "Your club admin reviews them before they go to The Goal Factory."}
            </div>
          </div>
          {isClubAdmin && <Link href="/club/orders?f=approval" className="btn btn--primary">Review</Link>}
        </div>
      )}

      {toPay.map((o) => (
        <div key={o.id} className="notice">
          <Icon name="card" />
          <div className="grow" style={{ minWidth: 220 }}>
            <strong>{o.title} is approved and ready for payment.</strong>
            <div style={{ fontSize: 13 }}>
              {showPrices
                ? <>TGF-{o.order_number} · {money(Number(o.total))} · Production starts as soon as it&apos;s paid.</>
                : canPay
                  ? <>TGF-{o.order_number} · Production starts as soon as it&apos;s paid.</>
                  : <>TGF-{o.order_number} · Your club admin handles the payment. Production starts as soon as it&apos;s paid.</>}
            </div>
          </div>
          {canPay && o.invoice_url && <a href={o.invoice_url} className="btn btn--primary">Pay now</a>}
        </div>
      ))}

      {needsFix && (
        <div className="notice">
          <Icon name="alert" />
          <div className="grow" style={{ minWidth: 220 }}>
            <strong>Changes were requested on TGF-{needsFix.order_number}.</strong>
            <div style={{ fontSize: 13 }}>Open it, fix what they asked and send it again.</div>
          </div>
          <Link href={`/coach/orders/${needsFix.id}`} className="btn btn--primary">Open order</Link>
        </div>
      )}

      <section className="g g4 stats4">
        <div className="card pad stat"><div className="h">{players.length}</div><p>Players on the roster</p></div>
        <div className="card pad stat"><div className="h">{orders.length}</div><p>Orders this season</p></div>
        <div className="card pad stat"><div className="h">{toPay.length}</div><p>Awaiting payment</p></div>
        {showPrices ? (
          <div className="card pad stat"><div className="h">{moneyShort(purchased)}</div><p>Team purchases · counts toward club cashback</p></div>
        ) : (
          <div className="card pad stat"><div className="h">{waitingClub.length}</div><p>Waiting for club approval</p></div>
        )}
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Start an order</h2>
        <div className="g g2">
          <Link href="/coach/orders/new" className="card pad start-card">
            <div className="mini mini-rows" aria-hidden>
              {(preview.length ? preview : [{ id: "a", first_name: "", jersey_number: 7, last_name: "Example", jersey_size: "AS", shorts_size: "AS" }]).map((p) => (
                <div key={p.id} className="row">
                  <span className="mono" style={{ width: 24 }}>{p.jersey_number ?? "—"}</span>
                  <span className="grow" style={{ fontWeight: 600, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.last_name}</span>
                  <span className="size">{p.jersey_size ?? "?"}</span>
                  <span className="size">{p.shorts_size ?? "?"}</span>
                </div>
              ))}
            </div>
            <div className="txt">
              <h3 className="h">Order by player</h3>
              <p className="desc">Names, numbers and sizes for each player. Best for full team kits.</p>
            </div>
            <Icon name="arrow" />
          </Link>
          <Link href="/coach/orders/new?type=quick" className="card pad start-card">
            <div className="mini mini-sizes" aria-hidden>
              {quickSizes.map(([size, n]) => (
                <div key={size}>
                  <div className="mono muted">{size}</div>
                  <div className="h" style={{ fontSize: 22, marginTop: 2 }}>× {n}</div>
                </div>
              ))}
            </div>
            <div className="txt">
              <h3 className="h">Quick order</h3>
              <p className="desc">Just quantities per size, no names. Best for spares and small top-ups.</p>
            </div>
            <Icon name="arrow" />
          </Link>
        </div>
        <div className="g g2" style={{ marginTop: 16 }}>
          <Link href="/coach/roster" className="card lrow" style={{ textDecoration: "none", borderTop: "1px solid var(--line)" }}>
            <Icon name="users" />
            <div className="grow">
              <strong>Manage roster</strong>
              <div className="muted" style={{ fontSize: 13 }}>{players.length} players · sizes saved for new orders</div>
            </div>
            <Icon name="arrow" />
          </Link>
          <Link href="/coach/products" className="card lrow" style={{ textDecoration: "none", borderTop: "1px solid var(--line)" }}>
            {catalog.images.slice(0, 2).map((src, i) => (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img key={src + i} src={src} alt="" className="thumb" style={{ width: 40, height: 40, marginLeft: i ? -24 : 0 }} />
            ))}
            {!catalog.images.length && <Icon name="shirt" />}
            <div className="grow">
              <strong>Club products</strong>
              <div className="muted" style={{ fontSize: 13 }}>{catalog.count} products{showPrices ? " at partner prices" : " for your team"}</div>
            </div>
            <Icon name="arrow" />
          </Link>
        </div>
      </section>

      <section>
        <div className="row between" style={{ marginBottom: 16 }}>
          <h2 className="h" style={{ fontSize: 26 }}>Your orders</h2>
          {orders.length > 5 && <Link href="/coach/orders" style={{ fontWeight: 600, fontSize: 14 }}>View all</Link>}
        </div>
        <OrderList orders={orders.slice(0, 5)} extras={extras} linkBase="/coach/orders" showPrices={showPrices} />
      </section>

    </>
  );
}
