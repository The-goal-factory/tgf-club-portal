import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listOrders } from "@/modules/orders/queries";

export default async function ClubOrders() {
  const session = await requireRole("club_admin");
  const orders = await listOrders({ clubId: session.clubId ?? "" });
  return (
    <>
      <div>
        <p className="eyebrow">All teams</p>
        <h1>Team Orders</h1>
      </div>
      <OrdersTable orders={orders} linkBase="/club/orders" />
    </>
  );
}
