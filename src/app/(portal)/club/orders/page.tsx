import Link from "next/link";
import { OrdersProgressTable } from "@/components/OrdersProgressTable";
import { requireRole } from "@/modules/auth/session";
import { listTeams } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";
import { ApprovalList } from "@/components/ApprovalList";

export default async function ClubOrders({ searchParams }: { searchParams: Promise<{ team?: string; f?: string }> }) {
  const session = await requireRole("club_admin");
  const { team, f } = await searchParams;
  const clubId = session.clubId ?? "";
  const [orders, teams] = await Promise.all([listOrders({ clubId }), listTeams(clubId)]);
  const selected = teams.find((t) => t.id === team) ?? null;
  const approval = f === "approval";
  const byTeam = selected ? orders.filter((o) => o.team_id === selected.id) : orders;
  const shown = approval ? byTeam.filter((o) => o.status === "club_review") : byTeam;
  const waitingCount = orders.filter((o) => o.status === "club_review").length;
  const countFor = (id: string) => orders.filter((o) => o.team_id === id).length;

  return (
    <>
      <header>
        <p className="eb">{selected ? selected.name : "All teams"}</p>
        <h1 className="h" style={{ fontSize: 56, marginTop: 10 }}>Team orders</h1>
      </header>
      <ApprovalList orders={byTeam} />
      <nav className="chips" aria-label="Filter by team">
        <Link href="/club/orders" aria-current={!selected && !approval ? "page" : undefined}>All teams ({orders.length})</Link>
        {waitingCount > 0 && (
          <Link href="/club/orders?f=approval" aria-current={approval ? "page" : undefined}>Needs your approval ({waitingCount})</Link>
        )}
        {teams.map((t) => (
          <Link key={t.id} href={`/club/orders?team=${t.id}`} aria-current={selected?.id === t.id && !approval ? "page" : undefined}>
            {t.name} ({countFor(t.id)})
          </Link>
        ))}
      </nav>
      <OrdersProgressTable orders={shown} linkBase="/club/orders" />
    </>
  );
}
