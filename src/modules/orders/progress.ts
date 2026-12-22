import type { OrderStatus } from "./status";
import { orderTracking, shortDate, type Tracking } from "./tracking";

/**
 * Where an order is, for the club views (redesign). Before production the order moves through
 * 5 steps (Draft → Club approval → Review → Payment → In production); after approval, through the
 * 7 production stages of `orderTracking`.
 */
export const PRE_STEPS = ["Draft", "Club approval", "Review by The Goal Factory", "Payment", "In production"] as const;

export type Progress =
  | { kind: "production"; step: number; total: number; name: string; detail: string; eta: string; tracking: Tracking }
  | { kind: "pre"; step: number; total: number; name: string; detail: string; eta: string; waitingOn: "coach" | "tgf" | "club" | null };

type OrderLike = {
  status: OrderStatus;
  approved_at: string | null;
  production_stage: string | null;
  production_stage_at: string | null;
  estimated_delivery_date: string | null;
};

export function orderProgress(o: OrderLike): Progress {
  const t = orderTracking(o);
  if (t) {
    const i = t.steps.findIndex((s) => s.state === "current");
    const step = o.status === "delivered" ? t.steps.length : i >= 0 ? i + 1 : t.steps.filter((s) => s.state === "done").length;
    const cur = t.steps[Math.min(step, t.steps.length) - 1];
    return {
      kind: "production",
      step,
      total: t.steps.length,
      name: o.status === "delivered" ? "Delivered" : cur?.label ?? "In production",
      detail: o.status === "delivered" ? "Received by your club." : `${cur?.detail ?? ""}.`,
      eta: o.status === "delivered" ? "Delivered" : shortDate(t.estimatedDelivery),
      tracking: t,
    };
  }
  switch (o.status) {
    case "changes_requested":
      return { kind: "pre", step: 1, total: 5, name: "Waiting on the coach", detail: "The Goal Factory asked for changes before approving.", eta: "Not dated yet", waitingOn: "coach" };
    case "club_review":
      return { kind: "pre", step: 2, total: 5, name: "Waiting for club approval", detail: "The club admin checks the order before it goes to The Goal Factory.", eta: "Not dated yet", waitingOn: "club" };
    case "submitted":
      return { kind: "pre", step: 3, total: 5, name: "In review", detail: "The Goal Factory is checking the order.", eta: "Not dated yet", waitingOn: "tgf" };
    case "payment_pending":
      return { kind: "pre", step: 4, total: 5, name: "Waiting for payment", detail: "Approved. Production starts as soon as it is paid.", eta: "Not dated yet", waitingOn: "club" };
    case "rejected":
      return { kind: "pre", step: 3, total: 5, name: "Rejected", detail: "The Goal Factory did not approve this order.", eta: "—", waitingOn: null };
    default:
      return { kind: "pre", step: 1, total: 5, name: "Draft", detail: "The coach has not sent it yet.", eta: "Not dated yet", waitingOn: "coach" };
  }
}

/** Filled segments for the 7-segment production bar (0 until production starts). */
export function productionSegments(p: Progress): number {
  return p.kind === "production" ? p.step : 0;
}
