import Link from "next/link";
import { Icon } from "@/components/Icon";
import { requireWorkspace } from "@/modules/auth/workspace";
import { getTeam } from "@/modules/clubs/queries";
import { filterRows, STATE_LABEL, teamStatus, type PlayerState } from "@/modules/roster/status";

const TONE: Record<PlayerState, string> = { ordered: "chip--ok", in_progress: "chip--info", none: "chip--warn" };

export default async function PlayerStatusPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { teamId } = await requireWorkspace();
  if (!teamId) return <div className="card">Your account is not assigned to a team yet.</div>;
  const { f } = await searchParams;
  const [team, status] = await Promise.all([getTeam(teamId), teamStatus(teamId)]);
  const rows = filterRows(status.players, f);
  const s = status.summary;
  const chip = (key: string | undefined, label: string) => (
    <Link href={key ? `/coach/status?f=${key}` : "/coach/status"} aria-current={(f ?? "") === (key ?? "") ? "page" : undefined}>
      {label}
    </Link>
  );

  return (
    <>
      <div>
        <p className="eyebrow">{team?.name} · {s.players} players</p>
        <h1>Player status</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          Who already has an order and who is still missing one, counted player by player. A player who appears in two
          orders counts once.
        </p>
      </div>

      <section className="totals" aria-label="Player totals">
        <div><div className="h">{s.players}</div><p>Players</p></div>
        <div><div className="h">{s.ordered}</div><p>Ordered (paid)</p></div>
        <div><div className="h">{s.inProgress}</div><p>In progress</p></div>
        <div><div className="h">{s.none}</div><p>Still missing</p></div>
      </section>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <nav className="chips" aria-label="Filter players">
          {chip(undefined, `All (${s.players})`)}
          {chip("none", `Still missing (${s.none})`)}
          {chip("in_progress", `In progress (${s.inProgress})`)}
          {chip("ordered", `Ordered (${s.ordered})`)}
        </nav>
        <a className="btn" href={`/coach/status/export${f ? `?f=${encodeURIComponent(f)}` : ""}`}>
          <Icon name="file" />Download CSV
        </a>
      </div>

      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>#</th>
              <th>Sizes</th>
              <th>Status</th>
              <th>Items</th>
              <th>Tracking</th>
              <th>Est. delivery</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={7} className="muted">No players in this view.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td><b>{r.name}</b></td>
                <td>{r.number ?? "—"}</td>
                <td className="muted" style={{ whiteSpace: "nowrap" }}>
                  {[r.sizes.jersey && `J ${r.sizes.jersey}`, r.sizes.shorts && `S ${r.sizes.shorts}`].filter(Boolean).join(" · ") || "No sizes"}
                </td>
                <td><span className={`chip ${TONE[r.state]}`}>{STATE_LABEL[r.state]}</span></td>
                <td style={{ fontSize: 13 }}>
                  {r.orderId ? (
                    <Link href={`/coach/orders/${r.orderId}`}>TGF-{r.orderNumber}</Link>
                  ) : r.storeOrder ? (
                    <span>Store {r.storeOrder}</span>
                  ) : (
                    "—"
                  )}
                  {r.items && <div className="muted">{r.items}</div>}
                </td>
                <td style={{ fontSize: 13 }}>
                  {r.step}
                  {r.tracking && <div className="muted">Tracking {r.tracking}</div>}
                </td>
                <td style={{ whiteSpace: "nowrap" }}>{r.eta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {status.quickOrders > 0 && (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {status.quickOrders} quick {status.quickOrders === 1 ? "order" : "orders"} (quantities without player names) {status.quickOrders === 1 ? "is" : "are"} not counted per player.
        </p>
      )}

      {status.unmatched.length > 0 && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className="eyebrow" style={{ margin: 0 }}>To review · {status.unmatched.length}</p>
          <p className="muted" style={{ margin: 0 }}>
            These items are not linked to a player on the roster yet (typed by hand, a store purchase with a number or name
            that does not match, or a removed player), so they are not counted above. The Goal Factory reviews store
            purchases; check the rest before contacting a player.
          </p>
          <div className="tblwrap"><table><tbody>
            {status.unmatched.map((u, i) => (
              <tr key={`${u.orderId}-${i}`}>
                <td><b>{u.name}</b></td>
                <td>
                  {u.orderId ? <Link href={`/coach/orders/${u.orderId}`}>TGF-{u.orderNumber}</Link> : <span>Store {u.storeOrder}</span>}
                </td>
                <td className="muted" style={{ fontSize: 13 }}>{u.items}</td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
      )}
    </>
  );
}
