export const ORDER_STATUSES = [
  "draft",
  "club_review",
  "submitted",
  "changes_requested",
  "rejected",
  "payment_pending",
  "confirmed",
  "in_production",
  "quality_control",
  "shipped",
  "delivered",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** The main path shown in the club's progress bar. */
export const ORDER_FLOW: OrderStatus[] = [
  "draft",
  "club_review",
  "submitted",
  "payment_pending",
  "confirmed",
  "in_production",
  "quality_control",
  "shipped",
  "delivered",
];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "Draft",
  club_review: "Club approval",
  submitted: "Submitted",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  payment_pending: "Payment pending",
  confirmed: "Confirmed",
  in_production: "In production",
  quality_control: "Quality control",
  shipped: "Shipped",
  delivered: "Delivered",
};

export type StatusTone = "neutral" | "info" | "warn" | "bad" | "accent" | "good";

export const STATUS_TONE: Record<OrderStatus, StatusTone> = {
  draft: "neutral",
  club_review: "warn",
  submitted: "info",
  changes_requested: "warn",
  rejected: "bad",
  payment_pending: "warn",
  confirmed: "info",
  in_production: "accent",
  quality_control: "accent",
  shipped: "good",
  delivered: "good",
};

/** Transitions TGF admins can make. Coaches move draft/changes_requested -> club_review (or submitted
 *  when the club has no club admin); club admins move club_review -> submitted / changes_requested
 *  (enforced again in the database by the team_orders_guard trigger). */
export const TGF_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  submitted: ["payment_pending", "confirmed", "changes_requested", "rejected"],
  changes_requested: ["rejected"],
  payment_pending: ["confirmed"],
  confirmed: ["in_production"],
  in_production: ["quality_control"],
  quality_control: ["shipped"],
  shipped: ["delivered"],
};

export function canTgfMove(from: OrderStatus, to: OrderStatus): boolean {
  return TGF_TRANSITIONS[from]?.includes(to) ?? false;
}

export const EDITABLE_BY_CLUB: OrderStatus[] = ["draft", "changes_requested"];
