import Link from "next/link";
import { SegBar } from "@/components/Progress";
import { money } from "@/components/SpendBars";
import { requireRole } from "@/modules/auth/session";
import { countPlayersByTeam, listTeams } from "@/modules/clubs/queries";
import { listCoaches } from "@/modules/clubs/members";
import { listOrders } from "@/modules/orders/queries";
import { orderProgress, productionSegments } from "@/modules/orders/progress";
import { STATUS_LABEL } from "@/modules/orders/status";
import { getClubSpend } from "@/modules/analytics/spend";
import { getClub } from "@/modules/clubs/queries";
import { teamsPhoto } from "@/modules/clubs/photos";

const CLOSED = ["delivered", "rejected"];

/** Teams (redesign: Teams): one card per team with its most advanced open order. */
export default async function ClubTeams() {
  const session = await requireRole("club_admin");
  const clubId = session.clubId ?? "";
  const [club, teams, coaches, orders, spend] = await Promise.all([
    getClub(clubId),
    listTeams(clubId),
    listCoaches(clubId),
    listOrders({ clubId }),
    getClubSpend({ clubId }),
  ]);
  const counts = await countPlayersByTeam(teams.map((t) => t.id));
  const spendByTeam = new Map((spend[0]?.teams ?? []).map((t) => [t.teamId, t.total]));
  const season = spend[0]?.season?.name;

  return (
    <>
      <header>
        <p className="eb">Your club{season ? ` · Season ${season}` : ""}</p>
        <h1 className="h" style={{ fontSize: 56, marginTop: 10 }}>Teams</h1>
        <p className="muted" style={{ margin: "12px 0 0" }}>Open a team to see its orders, roster and coach.</p>
      </header>

      {(() => {
        const photo = teamsPhoto(club?.slug);
        return (
          <div className="teams-banner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.src} alt={`${club?.name ?? "Club"} teams`} style={{ objectPosition: photo.position }} />
          </div>
        );
      })()}

      <div className="g" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 24 }}>
        {teams.map((t) => {
          const teamOrders = orders.filter((o) => o.team_id === t.id);
          const openOrders = teamOrders.filter((o) => !CLOSED.includes(o.status));
          const ranked = openOrders
            .map((o) => ({ o, p: orderProgress(o) }))
            .sort((a, b) => productionSegments(b.p) - productionSegments(a.p) || (b.p.kind === "pre" ? b.p.step : 0) - (a.p.kind === "pre" ? a.p.step : 0));
          const top = ranked[0];
          const names = coaches.filter((c) => c.team_id === t.id).map((c) => c.profile?.full_name || c.profile?.email);
          return (
            <Link key={t.id} href={`/club/teams/${t.id}`} className="card teamcard2">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>Season {t.season?.name ?? "—"}</div>
                <div className="h" style={{ fontSize: 40, marginTop: 4 }}>{t.name}</div>
                <div className="muted" style={{ marginTop: 8, fontSize: 14 }}>Coach: {names.length ? names.join(", ") : "not assigned yet"}</div>
              </div>
              <dl>
                <div><dd>{counts.get(t.id) ?? 0}</dd><dt>Players</dt></div>
                <div><dd>{teamOrders.length}</dd><dt>Orders</dt></div>
                <div><dd>{openOrders.length}</dd><dt>Open</dt></div>
              </dl>
              <div>
                {top ? (
                  <>
                    <div className="row between" style={{ fontSize: 13 }}>
                      <span className="mono">TGF-{top.o.order_number}</span>
                      <span style={{ fontWeight: 600, color: top.o.status === "changes_requested" ? "var(--err)" : "var(--ink)" }}>
                        {top.p.kind === "production" ? `${top.p.name} · ${top.p.step} of ${top.p.total}` : STATUS_LABEL[top.o.status]}
                      </span>
                    </div>
                    <div style={{ marginTop: 10 }}><SegBar filled={productionSegments(top.p)} /></div>
                  </>
                ) : (
                  <div className="muted" style={{ fontSize: 13 }}>No open orders</div>
                )}
              </div>
              <div className="row between" style={{ alignItems: "baseline" }}>
                <span className="muted" style={{ fontSize: 14 }}>Purchased this season</span>
                <span className="h" style={{ fontSize: 26 }}>{money(spendByTeam.get(t.id) ?? 0)}</span>
              </div>
            </Link>
          );
        })}
        {teams.length === 0 && <p className="card pad muted">Your club has no teams yet. The Goal Factory creates them.</p>}
      </div>
      {teams.length > 0 && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Each card shows the team&apos;s most advanced open order. Seven bars, one per production stage.</p>}
    </>
  );
}
