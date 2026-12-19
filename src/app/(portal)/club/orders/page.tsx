import Link from "next/link";
import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listTeams } from "@/modules/clubs/queries";
import { listOrders } from "@/modules/orders/queries";

export default async function ClubOrders({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const session = await requireRole("club_admin");
  const { team } = await searchParams;
  const clubId = session.clubId ?? "";
  const [orders, teams] = await Promise.all([listOrders({ clubId }), listTeams(clubId)]);
  const selected = teams.find((t) => t.id === team) ?? null;
  const shown = selected ? orders.filter((o) => o.team_id === selected.id) : orders;
  const countFor = (id: string) => orders.filter((o) => o.team_id === id).length;

  return (
    <>
      <div>
        <p className="eyebrow">{selected ? selected.name : "All teams"}</p>
        <h1>Team Orders</h1>
      </div>
      <nav className="chips" aria-label="Filter by team">
        <Link href="/club/orders" aria-current={!selected ? "page" : undefined}>All teams ({orders.length})</Link>
        {teams.map((t) => (
          <Link key={t.id} href={`/club/orders?team=${t.id}`} aria-current={selected?.id === t.id ? "page" : undefined}>
            {t.name} ({countFor(t.id)})
          </Link>
        ))}
      </nav>
      <OrdersTable orders={shown} linkBase="/club/orders" />
    </>
  );
}
