import { Icon, type IconName } from "@/components/Icon";
import { STATUS_LABEL, STATUS_TONE, type OrderStatus } from "@/modules/orders/status";

/** One icon per status, so it reads at a glance (kit: chip = icon + label, color by meaning). */
const STATUS_ICON: Record<OrderStatus, IconName> = {
  draft: "edit",
  club_review: "shield",
  submitted: "send",
  changes_requested: "alert",
  rejected: "x",
  payment_pending: "card",
  confirmed: "check",
  in_production: "printer",
  quality_control: "check",
  shipped: "truck",
  delivered: "box",
};

export function StatusPill({ status }: { status: OrderStatus }) {
  return (
    <span className={`pill t-${STATUS_TONE[status]}`}>
      <Icon name={STATUS_ICON[status]} />
      {STATUS_LABEL[status]}
    </span>
  );
}
