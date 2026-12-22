import Link from "next/link";
import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listOrders } from "@/modules/orders/queries";
import type { OrderStatus } from "@/modules/orders/status";

const FILTERS: { key: string; label: string; statuses?: OrderStatus[] }[] = [
  { key: "review", label: "To review", statuses: ["submitted"] },
  { key: "coach", label: "With the club", statuses: ["draft", "club_review", "changes_requested"] },
  { key: "production", label: "In progress", statuses: ["payment_pending", "confirmed", "in_production", "quality_control", "shipped"] },
  { key: "done", label: "Delivered", statuses: ["delivered"] },
  { key: "rejected", label: "Rejected", statuses: ["rejected"] },
  { key: "all", label: "All" },
];

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireRole("tgf_admin");
  const { f } = await searchParams;
  const all = await listOrders();
  const count = (statuses?: OrderStatus[]) => (statuses ? all.filter((o) => statuses.includes(o.status)).length : all.length);
  const active = FILTERS.find((x) => x.key === f) ?? (count(FILTERS[0].statuses) > 0 ? FILTERS[0] : FILTERS[FILTERS.length - 1]);
  const orders = active.statuses ? all.filter((o) => active.statuses!.includes(o.status)) : all;

  return (
    <>
      <div>
        <p className="eyebrow">All clubs</p>
        <h1>Team Orders</h1>
      </div>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }} aria-label="Filter orders">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={`/admin/orders?f=${x.key}`}
            className={x.key === active.key ? "btn primary" : "btn"}
            aria-current={x.key === active.key ? "page" : undefined}
          >
            {x.label} ({count(x.statuses)})
          </Link>
        ))}
      </nav>
      <OrdersTable orders={orders} showClub linkBase="/admin/orders" />
    </>
  );
}
