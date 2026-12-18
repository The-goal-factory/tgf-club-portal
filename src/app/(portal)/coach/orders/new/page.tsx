import Link from "next/link";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { getTeam } from "@/modules/clubs/queries";
import { listTeamItems } from "@/modules/orders/form";
import { listPlayers } from "@/modules/roster/roster";
import { createOrderAction, createQuickOrderAction } from "../actions";

const money = (n: number) => `$${n.toFixed(2)}`;
const VERSION_LABEL: Record<string, string> = { player: "Player version", fan: "Fan version" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ error?: string; type?: string }> }) {
  const session = await requireRole("coach");
  if (!session.teamId || !session.clubId) return <div className="card">Your account is not assigned to a team yet.</div>;
  const { error, type } = await searchParams;
  const quick = type === "quick";

  const [team, items, players] = await Promise.all([
    getTeam(session.teamId),
    listTeamItems(session.clubId, session.teamId),
    listPlayers(session.teamId),
  ]);

  // Usual kit preselected: home jersey, shorts and socks.
  const preselect = (title: string, type: string | null, uniform: string | null) => {
    const t = `${type ?? ""} ${title}`.toLowerCase();
    return uniform === "home" || t.includes("short") || t.includes("sock");
  };
  const defaultTitle = `${team?.name ?? "Team"} kits${team?.season?.name ? ` · ${team.season.name}` : ""}`;

  return (
    <>
      <div>
        <p className="eyebrow">{team?.name} · {players.length} players</p>
        <h1>New Team Order</h1>
      </div>

      <div className="grid" role="tablist" aria-label="Order type">
        <Link href="/coach/orders/new" className="card" aria-current={!quick ? "page" : undefined}
          style={{ textDecoration: "none", color: "inherit", borderColor: !quick ? "var(--gold)" : undefined }}>
          <b>Order by player</b>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            One line per player from your roster, with sizes, names and numbers. Best for full team kits.
          </div>
        </Link>
        <Link href="/coach/orders/new?type=quick" className="card" aria-current={quick ? "page" : undefined}
          style={{ textDecoration: "none", color: "inherit", borderColor: quick ? "var(--gold)" : undefined }}>
          <b>Quick order</b>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            Just how many of each size, no names. Best for extra sets, spares or small orders.
          </div>
        </Link>
      </div>

      <Notice error={error} />

      {quick ? (
        items.length === 0 ? (
          <div className="card muted">Your club has no products yet. The Goal Factory will add them soon.</div>
        ) : (
          <form action={createQuickOrderAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="card" style={{ display: "grid", gap: 14 }}>
              <div className="grid" style={{ alignItems: "end" }}>
                <label className="field">
                  Order name
                  <input className="input" name="title" required minLength={3} maxLength={80} defaultValue={`${team?.name ?? "Team"} · extra sets`} />
                </label>
                <label className="field">
                  Needed by (optional)
                  <input className="input" name="requestedDeliveryDate" type="date" />
                </label>
              </div>
              <label className="field">
                Notes for The Goal Factory (optional)
                <textarea className="input" name="notes" rows={2} maxLength={1000} />
              </label>
            </section>
            <div>
              <button className="btn primary" type="submit">Start quick order</button>
            </div>
          </form>
        )
      ) : (<>
      <p className="muted" style={{ margin: 0 }}>
        Pick what this order includes. We&apos;ll build the list with every player on your roster and their saved sizes.
      </p>

      {players.length === 0 ? (
        <div className="card">
          Your roster is empty. <Link href="/coach/roster">Add your players first</Link>, then come back.
        </div>
      ) : items.length === 0 ? (
        <div className="card muted">Your club has no products yet. The Goal Factory will add them soon.</div>
      ) : (
        <form action={createOrderAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="card" style={{ display: "grid", gap: 14 }}>
            <div className="grid" style={{ alignItems: "end" }}>
              <label className="field">
                Order name
                <input className="input" name="title" required minLength={3} maxLength={80} defaultValue={defaultTitle} />
              </label>
              <label className="field">
                Needed by (optional)
                <input className="input" name="requestedDeliveryDate" type="date" />
              </label>
            </div>
            <label className="field">
              Notes for The Goal Factory (optional)
              <textarea className="input" name="notes" rows={2} maxLength={1000} />
            </label>
          </section>

          <section className="card">
            <h2 style={{ marginTop: 0 }}>What&apos;s in this order?</h2>
            <div style={{ display: "grid", gap: 10 }}>
              {items.map((i) => (
                <label key={i.id} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <input type="checkbox" name="itemIds" value={i.id} defaultChecked={preselect(i.title, i.productType, i.uniformType)} style={{ marginTop: 4 }} />
                  {i.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.imageUrl} alt="" style={{ width: 52, height: 52, objectFit: "contain", background: "#fff", borderRadius: 6, flex: "none" }} />
                  )}
                  <span>
                    <b>{i.title}</b> · {money(i.price)}
                    <span className="muted" style={{ display: "block", fontSize: 13 }}>
                      {[i.version ? VERSION_LABEL[i.version] : null, i.personalizable ? "Name and number" : null, i.sizes.map((s) => s.size).join(" · ")]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <div>
            <button className="btn primary" type="submit">Create draft</button>
          </div>
        </form>
      )}
      </>)}
    </>
  );
}
