import { STATUS_LABEL, STATUS_TONE, type OrderStatus } from "@/modules/orders/status";

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`pill t-${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}
