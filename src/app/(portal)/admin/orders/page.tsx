import { OrdersTable } from "@/components/OrdersTable";
import { requireRole } from "@/modules/auth/session";
import { listOrders } from "@/modules/orders/queries";

export default async function AdminOrders() {
  await requireRole("tgf_admin");
  const orders = await listOrders();
  return (
    <>
      <div>
        <p className="eyebrow">All clubs · approve, edit and export come in phase 7</p>
        <h1>Team Orders</h1>
      </div>
      <OrdersTable orders={orders} showClub />
    </>
  );
}
